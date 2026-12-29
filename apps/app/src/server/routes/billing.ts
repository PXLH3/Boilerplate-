import { createRoute, z } from "@hono/zod-openapi";
import { commerce, productIds, products } from "@repo/config/commerce";
import { features } from "@repo/config/features";
import { getLookupKey, intervals, paidPlanIds, planIds } from "@repo/config/plans";
import { getEnvironment, getUrls, site } from "@repo/config/site";
import type { Database } from "@repo/db";
import {
  accountTypes,
  billingCustomer,
  billingProfile,
  freeAccess,
  orderKinds,
  orderStatuses,
  salesOrder,
  subscription,
} from "@repo/db/schema";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { cancellationEmail } from "../emails/cancellation.ts";
import { activeStatuses, getActivePlan } from "../lib/access.ts";
import { reportError } from "../lib/alerts.ts";
import { getUserLocale } from "../lib/auth.ts";
import { sendEmail } from "../lib/email.ts";
import { ApiError } from "../lib/errors.ts";
import { claimFreeUse } from "../lib/free-use.ts";
import {
  createRouter,
  dateSchema,
  errorResponses,
  json,
  jsonBody,
  okSchema,
} from "../lib/router.ts";
import {
  createStripe,
  getOrCreateCustomer,
  getPriceId,
  isSoldByStripe,
  syncSubscription,
  vatExemptFooter,
} from "../lib/stripe.ts";
import {
  denyImpersonation,
  requireManager,
  requireMember,
  requireSession,
} from "../middleware/auth.ts";

const billingSchema = z
  .object({
    plan: z.enum(planIds),
    subscription: z
      .object({
        planId: z.enum(paidPlanIds),
        interval: z.enum(intervals),
        isPastDue: z.boolean(),
        currentPeriodEnd: dateSchema,
        cancelAtPeriodEnd: z.boolean(),
      })
      .nullable(),
    /** End of the free access offered by the support team, if there is one. */
    freeAccessEndsAt: dateSchema.nullable(),
  })
  .openapi("Billing");

const profileSchema = z
  .object({
    type: z.enum(accountTypes),
    legalName: z.string().trim().max(200),
    address: z.string().trim().max(300),
    postalCode: z.string().trim().max(20),
    city: z.string().trim().max(100),
    country: z.string().regex(/^([A-Z]{2})?$/),
    vatNumber: z.string().trim().max(30),
    registrationNumber: z.string().trim().max(50),
  })
  .openapi("BillingProfile");

const orderSchema = z
  .object({
    id: z.string(),
    kind: z.enum(orderKinds),
    item: z.string(),
    amount: z.number(),
    tax: z.number(),
    refunded: z.number(),
    currency: z.string(),
    status: z.enum(orderStatuses),
    invoiceUrl: z.string().nullable(),
    trackingNumber: z.string().nullable(),
    createdAt: dateSchema,
  })
  .openapi("Order");

const urlSchema = z.object({ url: z.url() }).openapi("Redirect");

/** Plan of the active organization, and the Stripe pages to buy or manage it. */
export const billingRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "Get the plan and the subscription of the active organization",
      middleware: [requireSession, requireMember] as const,
      responses: { 200: json(billingSchema, "The current plan"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { organizationId } = c.var.membership;
      const [plan, [current], [offer]] = await Promise.all([
        getActivePlan(db, organizationId),
        db
          .select()
          .from(subscription)
          .where(
            and(
              eq(subscription.organizationId, organizationId),
              inArray(subscription.status, activeStatuses),
            ),
          )
          .limit(1),
        db
          .select({ endsAt: freeAccess.endsAt })
          .from(freeAccess)
          .where(
            and(
              eq(freeAccess.organizationId, organizationId),
              isNull(freeAccess.revokedAt),
              gt(freeAccess.endsAt, new Date()),
            ),
          )
          .orderBy(desc(freeAccess.endsAt))
          .limit(1),
      ]);
      return c.json(
        {
          plan,
          subscription: current
            ? {
                planId: current.planId,
                interval: current.interval,
                isPastDue: current.status === "past_due",
                currentPeriodEnd: current.currentPeriodEnd.toISOString(),
                cancelAtPeriodEnd: current.cancelAtPeriodEnd,
              }
            : null,
          freeAccessEndsAt: offer?.endsAt.toISOString() ?? null,
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/checkout",
      summary: "Open a Stripe Checkout page to buy a plan",
      middleware: [requireSession, denyImpersonation, requireMember, requireManager] as const,
      request: {
        body: jsonBody(z.object({ planId: z.enum(paidPlanIds), interval: z.enum(intervals) })),
      },
      responses: { 200: json(urlSchema, "Address of the Checkout page"), ...errorResponses },
    }),
    async (c) => {
      const { db, user } = c.var;
      const { organizationId } = c.var.membership;
      const { planId, interval } = c.req.valid("json");
      const stripe = createStripe(c.env);

      const [previous] = await db
        .select({ id: subscription.id })
        .from(subscription)
        .where(eq(subscription.organizationId, organizationId))
        .limit(1);
      const hasTrial = !previous && commerce.trialDays > 0 && (await claimFreeUse(c)) === null;
      const [active] = await db
        .select({ id: subscription.id })
        .from(subscription)
        .where(
          and(
            eq(subscription.organizationId, organizationId),
            inArray(subscription.status, activeStatuses),
          ),
        )
        .limit(1);
      if (active) throw new ApiError(409, "billing.already_subscribed");

      const customer = await getOrCreateCustomer(db, stripe, organizationId, user.email);
      const returnUrl = `${getUrls(getEnvironment(c.env.ENVIRONMENT)).app}/billing`;
      const checkout = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer,
        locale: getUserLocale(user),
        line_items: [
          { price: await getPriceId(stripe, getLookupKey(planId, interval)), quantity: 1 },
        ],
        allow_promotion_codes: true,
        ...(await getSellerOptions(db, organizationId)),
        subscription_data: {
          metadata: { organizationId },
          ...(hasTrial && { trial_period_days: commerce.trialDays }),
        },
        success_url: `${returnUrl}?checkout=success`,
        cancel_url: returnUrl,
      });
      if (!checkout.url) throw new Error("Stripe returned a Checkout session without an address");
      return c.json({ url: checkout.url }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/purchase",
      summary: "Open a Stripe Checkout page to buy a product once",
      middleware: [requireSession, denyImpersonation, requireMember, requireManager] as const,
      request: { body: jsonBody(z.object({ productId: z.enum(productIds) })) },
      responses: { 200: json(urlSchema, "Address of the Checkout page"), ...errorResponses },
    }),
    async (c) => {
      const { db, user } = c.var;
      const { organizationId } = c.var.membership;
      const { productId } = c.req.valid("json");
      const product = products.find(({ id }) => id === productId);
      const physical = product?.physical ?? false;
      if (!product || !features.oneTimePurchases || (physical && !features.shipping)) {
        throw new ApiError(404, "not_found");
      }
      // A lifetime access is bought once.
      if (product.plan && (await getActivePlan(db, organizationId)) === product.plan) {
        throw new ApiError(409, "billing.already_subscribed");
      }
      const stripe = createStripe(c.env);
      const customer = await getOrCreateCustomer(db, stripe, organizationId, user.email);
      const returnUrl = `${getUrls(getEnvironment(c.env.ENVIRONMENT)).app}/billing`;
      const checkout = await stripe.checkout.sessions.create({
        mode: "payment",
        customer,
        locale: getUserLocale(user),
        line_items: [{ price: await getPriceId(stripe, productId), quantity: 1 }],
        allow_promotion_codes: true,
        ...(await getSellerOptions(db, organizationId, physical)),
        // Stripe sends its own receipt when it is the seller.
        ...(!isSoldByStripe(physical) && {
          invoice_creation: {
            enabled: true,
            ...(!commerce.automaticTax && { invoice_data: { footer: vatExemptFooter } }),
          },
        }),
        metadata: { organizationId, productId },
        ...(physical && {
          shipping_address_collection: {
            allowed_countries: [...commerce.shippingCountries],
          },
          shipping_options: [
            {
              shipping_rate_data: {
                type: "fixed_amount" as const,
                display_name: "Standard",
                fixed_amount: { amount: commerce.shippingPrice, currency: site.currency },
                tax_behavior: "inclusive" as const,
              },
            },
          ],
        }),
        success_url: `${returnUrl}?checkout=success`,
        cancel_url: returnUrl,
      });
      if (!checkout.url) throw new Error("Stripe returned a Checkout session without an address");
      return c.json({ url: checkout.url }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/orders",
      summary: "List the purchases and invoices of the active organization",
      middleware: [requireSession, requireMember, requireManager] as const,
      responses: { 200: json(z.array(orderSchema), "Newest first"), ...errorResponses },
    }),
    async (c) => {
      const rows = await c.var.db
        .select()
        .from(salesOrder)
        .where(eq(salesOrder.organizationId, c.var.membership.organizationId))
        .orderBy(desc(salesOrder.createdAt))
        .limit(100);
      return c.json(
        rows.map((row) => orderSchema.parse({ ...row, createdAt: row.createdAt.toISOString() })),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/profile",
      summary: "Get who the active organization is on its invoices",
      middleware: [requireSession, requireMember] as const,
      responses: { 200: json(profileSchema, "Empty fields when unknown"), ...errorResponses },
    }),
    async (c) => {
      const [profile] = await c.var.db
        .select()
        .from(billingProfile)
        .where(eq(billingProfile.organizationId, c.var.membership.organizationId));
      // A team created after signup has no profile yet: it is a company.
      return c.json(
        profileSchema.parse(
          profile ?? {
            type: "company",
            legalName: "",
            address: "",
            postalCode: "",
            city: "",
            country: "",
            vatNumber: "",
            registrationNumber: "",
          },
        ),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/profile",
      summary: "Change who the active organization is on its invoices",
      middleware: [requireSession, denyImpersonation, requireMember, requireManager] as const,
      request: { body: jsonBody(profileSchema) },
      responses: { 200: json(okSchema, "Saved"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { organizationId } = c.var.membership;
      const profile = c.req.valid("json");
      await db
        .insert(billingProfile)
        .values({ organizationId, ...profile })
        .onConflictDoUpdate({ target: billingProfile.organizationId, set: profile });
      const [customer] = await db
        .select()
        .from(billingCustomer)
        .where(eq(billingCustomer.organizationId, organizationId));
      // Stripe prints these on the next invoices.
      if (customer && c.env.STRIPE_SECRET_KEY) {
        await createStripe(c.env).customers.update(customer.stripeCustomerId, {
          name: profile.legalName,
          address: {
            line1: profile.address,
            postal_code: profile.postalCode,
            city: profile.city,
            country: profile.country,
          },
        });
      }
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/cancel",
      summary: "Cancel the subscription at the end of the paid period, and confirm it by email",
      middleware: [requireSession, denyImpersonation, requireMember, requireManager] as const,
      responses: { 200: json(okSchema, "Canceled now or before"), ...errorResponses },
    }),
    async (c) => {
      const { db, user } = c.var;
      const { organizationId } = c.var.membership;
      const findActive = async () => {
        const [row] = await db
          .select()
          .from(subscription)
          .where(
            and(
              eq(subscription.organizationId, organizationId),
              inArray(subscription.status, activeStatuses),
            ),
          )
          .limit(1);
        return row;
      };
      const current = await findActive();
      if (!current) throw new ApiError(404, "billing.no_subscription");
      if (current.cancelAtPeriodEnd) return c.json({ ok: true as const }, 200);

      const receivedAt = new Date();
      const stripe = createStripe(c.env);
      await stripe.subscriptions.update(current.id, { cancel_at_period_end: true });
      await syncSubscription(db, stripe, current.id);
      const email = cancellationEmail(getUserLocale(user), {
        planId: current.planId,
        receivedAt,
        endsAt: (await findActive())?.currentPeriodEnd ?? receivedAt,
        url: `${getUrls(getEnvironment(c.env.ENVIRONMENT)).app}/billing`,
      });
      // The cancellation is done: a failed email must not make it look refused.
      c.executionCtx.waitUntil(
        sendEmail(c.env, user.email, email).catch((error) =>
          reportError(db, error, { method: "EMAIL", route: "cancellation" }),
        ),
      );
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/portal",
      summary: "Open the Stripe page to manage the card, the invoices and the subscription",
      middleware: [requireSession, denyImpersonation, requireMember, requireManager] as const,
      responses: { 200: json(urlSchema, "Address of the customer portal"), ...errorResponses },
    }),
    async (c) => {
      const [customer] = await c.var.db
        .select()
        .from(billingCustomer)
        .where(eq(billingCustomer.organizationId, c.var.membership.organizationId));
      if (!customer) throw new ApiError(404, "billing.no_customer");
      const { url } = await createStripe(c.env).billingPortal.sessions.create({
        customer: customer.stripeCustomerId,
        locale: getUserLocale(c.var.user),
        return_url: `${getUrls(getEnvironment(c.env.ENVIRONMENT)).app}/billing`,
      });
      return c.json({ url }, 200);
    },
  );

/**
 * Seller, address and tax options shared by both kinds of Checkout. When Stripe is the seller, it
 * asks for the address and the VAT number itself, and refuses these options. Otherwise a company
 * can give its VAT number when Stripe computes the tax.
 */
async function getSellerOptions(db: Database, organizationId: string, isPhysical = false) {
  if (isSoldByStripe(isPhysical)) return { managed_payments: { enabled: true } };
  const [profile] = await db
    .select({ type: billingProfile.type })
    .from(billingProfile)
    .where(eq(billingProfile.organizationId, organizationId));
  return {
    billing_address_collection: "required" as const,
    customer_update: { address: "auto" as const, name: "auto" as const },
    automatic_tax: { enabled: commerce.automaticTax },
    ...(commerce.automaticTax &&
      profile?.type !== "individual" && { tax_id_collection: { enabled: true } }),
  };
}
