import { createRoute, z } from "@hono/zod-openapi";
import { intervals, paidPlanIds, planIds } from "@repo/config/plans";
import { getEnvironment, getUrls } from "@repo/config/site";
import { billingCustomer, freeAccess, subscription } from "@repo/db/schema";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { activeStatuses, getActivePlan } from "../lib/access.ts";
import { getUserLocale } from "../lib/auth.ts";
import { ApiError } from "../lib/errors.ts";
import { createRouter, dateSchema, errorResponses, json, jsonBody } from "../lib/router.ts";
import { createStripe, getOrCreateCustomer, getPriceId } from "../lib/stripe.ts";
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
        line_items: [{ price: await getPriceId(stripe, planId, interval), quantity: 1 }],
        allow_promotion_codes: true,
        subscription_data: { metadata: { organizationId } },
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
