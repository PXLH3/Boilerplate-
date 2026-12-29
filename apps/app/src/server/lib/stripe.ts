import { commerce, productIds } from "@repo/config/commerce";
import { getPlanIdByLookupKey, intervals } from "@repo/config/plans";
import { site } from "@repo/config/site";
import type { Database } from "@repo/db";
import {
  billingCustomer,
  billingProfile,
  type DisputeStatus,
  failedPayment,
  member,
  organization,
  salesOrder,
  stripeEvent,
  subscription,
  subscriptionStatuses,
  user,
} from "@repo/db/schema";
import { and, eq, like, lt, or } from "drizzle-orm";
import Stripe from "stripe";
import { ApiError } from "./errors.ts";

/** After this delay, an event still marked as processing comes from a Worker that crashed. */
const processingTimeoutMs = 5 * 60 * 1000;

/** Creates the Stripe client, or refuses with `billing.not_configured` when the key is missing. */
export function createStripe(env: Env): Stripe {
  if (!env.STRIPE_SECRET_KEY) throw new ApiError(503, "billing.not_configured");
  return new Stripe(env.STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient() });
}

/** Printed on each invoice when the seller does not charge VAT. */
export const vatExemptFooter = "TVA non applicable, art. 293 B du CGI";

/** Tells if Stripe sells an item in place of the publisher. It refuses the physical products. */
export function isSoldByStripe(isPhysical = false): boolean {
  return commerce.seller === "stripe" && !isPhysical;
}

/** Returns the Stripe customer of an organization, and creates it the first time. */
export async function getOrCreateCustomer(
  db: Database,
  stripe: Stripe,
  organizationId: string,
  email: string,
): Promise<string> {
  const find = () =>
    db.select().from(billingCustomer).where(eq(billingCustomer.organizationId, organizationId));
  const [existing] = await find();
  if (existing) return existing.stripeCustomerId;

  const [profile] = await db
    .select()
    .from(billingProfile)
    .where(eq(billingProfile.organizationId, organizationId));
  const customer = await stripe.customers.create(
    {
      email,
      metadata: { organizationId },
      ...(profile?.legalName && { name: profile.legalName }),
      ...(profile?.country && {
        address: {
          line1: profile.address,
          postal_code: profile.postalCode,
          city: profile.city,
          country: profile.country,
        },
      }),
      // Stripe writes its own invoices when it is the seller.
      ...(!isSoldByStripe() &&
        !commerce.automaticTax && { invoice_settings: { footer: vatExemptFooter } }),
    },
    // Two clicks at the same time must not create two customers.
    { idempotencyKey: `customer-${organizationId}-${email}` },
  );
  await db
    .insert(billingCustomer)
    .values({ organizationId, stripeCustomerId: customer.id })
    .onConflictDoNothing();
  const [saved] = await find();
  if (!saved) throw new Error("The Stripe customer was not saved");
  return saved.stripeCustomerId;
}

/** Finds the active Stripe price of a plan by its lookup key. */
export async function getPriceId(stripe: Stripe, lookupKey: string): Promise<string> {
  const { data } = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  if (!data[0]) throw new Error(`No active Stripe price has the lookup key ${lookupKey}`);
  return data[0].id;
}

/** Returns the organization of a Stripe customer, or `null` when it is unknown or deleted. */
async function findOrganizationId(
  db: Database,
  customer: string | { id: string } | null,
): Promise<string | null> {
  if (!customer) return null;
  const stripeCustomerId = typeof customer === "string" ? customer : customer.id;
  const [row] = await db
    .select({ organizationId: billingCustomer.organizationId })
    .from(billingCustomer)
    .where(eq(billingCustomer.stripeCustomerId, stripeCustomerId));
  return row?.organizationId ?? null;
}

const toDate = (seconds: number) => new Date(seconds * 1000);

/**
 * Copies the current state of a subscription from Stripe. Reading it again, instead of trusting
 * the event, makes duplicates and events in the wrong order harmless. Call it after each change
 * made in Stripe, to show the result without waiting for the webhook. Throws when its price has no known lookup key, or when Stripe adds an unknown status.
 */
export async function syncSubscription(db: Database, stripe: Stripe, subscriptionId: string) {
  const current = await stripe.subscriptions.retrieve(subscriptionId);
  const organizationId = await findOrganizationId(db, current.customer);
  if (!organizationId) return;

  const item = current.items.data[0];
  const planId = getPlanIdByLookupKey(item?.price.lookup_key ?? null);
  const interval = intervals.find((known) => known === item?.price.recurring?.interval);
  if (!item || !planId || !interval) {
    throw new Error(`Subscription ${subscriptionId} has a price that matches no plan`);
  }
  const status = subscriptionStatuses.find((known) => known === current.status);
  if (!status) throw new Error(`Unknown subscription status: ${current.status}`);
  const values = {
    organizationId,
    planId,
    status,
    interval,
    amount: (item.price.unit_amount ?? 0) * (item.quantity ?? 1),
    currency: item.price.currency,
    currentPeriodEnd: toDate(item.current_period_end),
    // Stripe uses either field, depending on how the cancellation was asked.
    cancelAtPeriodEnd: current.cancel_at_period_end || current.cancel_at !== null,
    startedAt: toDate(current.start_date),
    endedAt: current.ended_at ? toDate(current.ended_at) : null,
  };
  await db
    .insert(subscription)
    .values({ id: subscriptionId, ...values })
    .onConflictDoUpdate({ target: subscription.id, set: values });
}

/** Records an invoice that could not be paid, or marks it as resolved, from its state in Stripe. */
async function syncInvoice(db: Database, stripe: Stripe, invoiceId: string) {
  const invoice = await stripe.invoices.retrieve(invoiceId);
  const organizationId = await findOrganizationId(db, invoice.customer);
  if (!organizationId) return;
  if (invoice.status === "paid") {
    await recordSubscriptionSale(db, stripe, invoice, organizationId);
  }

  if (invoice.status === "open" && invoice.attempt_count > 0) {
    await db
      .insert(failedPayment)
      .values({
        id: invoiceId,
        organizationId,
        amount: invoice.amount_remaining,
        currency: invoice.currency,
        failedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: failedPayment.id,
        set: { amount: invoice.amount_remaining, resolvedAt: null },
      });
  } else if (invoice.status !== "open") {
    await db
      .update(failedPayment)
      .set({ resolvedAt: new Date() })
      .where(eq(failedPayment.id, invoiceId));
  }
}

/** Buyer of an organization, copied into the order so that it outlives the account. */
async function findBuyer(db: Database, organizationId: string) {
  const [buyer] = await db
    .select({ name: organization.name, email: user.email, legalName: billingProfile.legalName })
    .from(organization)
    .innerJoin(member, eq(member.organizationId, organization.id))
    .innerJoin(user, eq(user.id, member.userId))
    .leftJoin(billingProfile, eq(billingProfile.organizationId, organization.id))
    .where(and(eq(organization.id, organizationId), like(member.role, "%owner%")));
  return { buyerName: buyer?.legalName || buyer?.name || "", buyerEmail: buyer?.email ?? "" };
}

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

/** Records the sale of a product paid once, when its Checkout session is paid. */
async function syncPurchase(db: Database, stripe: Stripe, sessionId: string) {
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["invoice"] });
  if (session.mode !== "payment" || session.payment_status === "unpaid") return;
  const organizationId = await findOrganizationId(db, session.customer);
  const item = productIds.find((id) => id === session.metadata?.productId);
  if (!organizationId || !item) return;

  const shipping = session.collected_information?.shipping_details;
  const invoice = typeof session.invoice === "string" ? null : session.invoice;
  await db
    .insert(salesOrder)
    .values({
      organizationId,
      kind: "one_time",
      stripeId: session.id,
      paymentIntentId: idOf(session.payment_intent),
      item,
      amount: session.amount_total ?? 0,
      tax: session.total_details?.amount_tax ?? 0,
      currency: session.currency ?? site.currency,
      ...(await findBuyer(db, organizationId)),
      invoiceUrl: invoice?.hosted_invoice_url ?? null,
      shippingAddress: shipping
        ? [
            shipping.name,
            shipping.address.line1,
            shipping.address.line2,
            `${shipping.address.postal_code ?? ""} ${shipping.address.city ?? ""}`.trim(),
            shipping.address.country,
          ]
            .filter(Boolean)
            .join("\n")
        : null,
    })
    .onConflictDoNothing();
}

/** Records the sale of a paid subscription invoice. Throws when its price matches no plan. */
async function recordSubscriptionSale(
  db: Database,
  stripe: Stripe,
  invoice: Stripe.Invoice,
  organizationId: string,
) {
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription);
  if (!subscriptionId || !invoice.amount_paid || !invoice.id) return;
  const { items } = await stripe.subscriptions.retrieve(subscriptionId);
  const item = getPlanIdByLookupKey(items.data[0]?.price.lookup_key ?? null);
  if (!item) throw new Error(`Subscription ${subscriptionId} has a price that matches no plan`);
  const { data } = await stripe.invoicePayments.list({ invoice: invoice.id, limit: 1 });
  await db
    .insert(salesOrder)
    .values({
      organizationId,
      kind: "subscription",
      stripeId: invoice.id,
      subscriptionId,
      paymentIntentId: idOf(data[0]?.payment.payment_intent),
      item,
      amount: invoice.amount_paid,
      tax: (invoice.total_taxes ?? []).reduce((total, tax) => total + tax.amount, 0),
      currency: invoice.currency,
      ...(await findBuyer(db, organizationId)),
      invoiceUrl: invoice.hosted_invoice_url ?? null,
    })
    .onConflictDoNothing();
}

/** Copies what was refunded on a payment, whether from the admin panel or from Stripe. */
async function syncRefund(db: Database, stripe: Stripe, chargeId: string) {
  const charge = await stripe.charges.retrieve(chargeId);
  const paymentIntentId = idOf(charge.payment_intent);
  if (!paymentIntentId) return;
  await db
    .update(salesOrder)
    .set({
      refunded: charge.amount_refunded,
      status: charge.refunded ? "refunded" : "partially_refunded",
    })
    .where(eq(salesOrder.paymentIntentId, paymentIntentId));
}

/** What each Stripe status of a dispute means for a sale. */
const disputeStates: Record<string, DisputeStatus> = {
  warning_needs_response: "inquiry",
  warning_under_review: "inquiry",
  needs_response: "open",
  under_review: "open",
  appeal_needs_response: "open",
  appeal_under_review: "open",
  lost: "lost",
  won: "closed",
  warning_closed: "closed",
  prevented: "closed",
};

/**
 * Copies the current state of a dispute from Stripe into its sale. Stripe emails the seller, who
 * answers in its dashboard. Throws when Stripe adds an unknown status.
 */
async function syncDispute(db: Database, stripe: Stripe, disputeId: string) {
  const dispute = await stripe.disputes.retrieve(disputeId);
  const paymentIntentId = idOf(dispute.payment_intent);
  if (!paymentIntentId) return;
  const disputeStatus = disputeStates[dispute.status];
  if (!disputeStatus) throw new Error(`Unknown dispute status: ${dispute.status}`);
  const dueBy = dispute.status.endsWith("needs_response") && dispute.evidence_details.due_by;
  await db
    .update(salesOrder)
    .set({ disputeStatus, disputeDueAt: dueBy ? toDate(dueBy) : null })
    .where(eq(salesOrder.paymentIntentId, paymentIntentId));
}

/** Applies one event. Only the types enabled on the Stripe webhook do something. */
async function applyEvent(db: Database, stripe: Stripe, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return syncSubscription(db, stripe, event.data.object.id);
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      if (event.data.object.id) await syncPurchase(db, stripe, event.data.object.id);
      return;
    case "charge.refunded":
      if (event.data.object.id) await syncRefund(db, stripe, event.data.object.id);
      return;
    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed":
      return syncDispute(db, stripe, event.data.object.id);
    case "invoice.payment_failed":
    case "invoice.paid":
    case "invoice.voided":
    case "invoice.marked_uncollectible":
      if (event.data.object.id) await syncInvoice(db, stripe, event.data.object.id);
  }
}

/**
 * Reserves an event in one atomic query. Returns `false` when it was already processed or is
 * running. A failed event, or one left by a crash, can be reserved again.
 */
async function claimEvent(db: Database, event: Stripe.Event, now: Date): Promise<boolean> {
  const claimed = await db
    .insert(stripeEvent)
    .values({ id: event.id, type: event.type, status: "processing", updatedAt: now })
    .onConflictDoUpdate({
      target: stripeEvent.id,
      set: { status: "processing", error: null, updatedAt: now },
      setWhere: or(
        eq(stripeEvent.status, "failed"),
        and(
          eq(stripeEvent.status, "processing"),
          lt(stripeEvent.updatedAt, new Date(now.getTime() - processingTimeoutMs)),
        ),
      ),
    })
    .returning({ id: stripeEvent.id });
  return claimed.length > 0;
}

/**
 * Processes a Stripe event at most once at a time, and never again after a success.
 * Throws `webhook.in_progress` when another request is processing it, and
 * `webhook.processing_failed` after saving the error, so that Stripe sends the event again.
 */
export async function handleStripeEvent(
  db: Database,
  stripe: Stripe,
  event: Stripe.Event,
): Promise<void> {
  const setStatus = (values: { status: "processed" | "failed"; error: string | null }) =>
    db
      .update(stripeEvent)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(stripeEvent.id, event.id));

  if (!(await claimEvent(db, event, new Date()))) {
    const [known] = await db.select().from(stripeEvent).where(eq(stripeEvent.id, event.id));
    if (known?.status === "processed") return;
    throw new ApiError(409, "webhook.in_progress");
  }
  try {
    await applyEvent(db, stripe, event);
  } catch (error) {
    console.error(`Stripe event ${event.id} (${event.type}) failed`, error);
    // Some Stripe errors have an empty message.
    const message = error instanceof Error ? error.message || error.name : String(error);
    await setStatus({ status: "failed", error: message.slice(0, 500) });
    throw new ApiError(500, "webhook.processing_failed");
  }
  await setStatus({ status: "processed", error: null });
}
