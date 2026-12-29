import { getEnvironment, getUrls, type Locale, site } from "@repo/config/site";
import type { Database } from "@repo/db";
import { billingProfile, salesOrder, subscription, withdrawal } from "@repo/db/schema";
import { and, asc, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { withdrawalNoticeEmail } from "../emails/withdrawal-notice.ts";
import { withdrawalReceiptEmail } from "../emails/withdrawal-receipt.ts";
import { activeStatuses } from "./access.ts";
import { reportError } from "./alerts.ts";
import { sendEmail } from "./email.ts";
import { ApiError } from "./errors.ts";
import { createStripe, syncSubscription } from "./stripe.ts";

const dayMs = 24 * 60 * 60 * 1000;

/** Days that the law gives a consumer to change their mind. */
const withdrawalDays = 14;
/** Extra days left open: a period that ends on a weekend or a holiday runs to the next open day. */
const extraDays = 4;
/** For a parcel, the period starts on delivery, which the app does not know: counted from shipping. */
const parcelDays = 30;
/** Days that the law gives the seller to refund, and when the support team is reminded of it. */
const refundDays = 14;
const reminderDays = 10;

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * dayMs);

/** Last day to refund the buyer after a withdrawal. */
export const getRefundLimit = (requestedAt: Date) => addDays(requestedAt, refundDays);

/** Purchase that a consumer can still withdraw from. */
export interface Contract {
  /** Stripe subscription, or sale of a product paid once. */
  id: string;
  /** Product or plan id. */
  item: string;
  /** First payment, `null` during a trial. */
  amount: number | null;
  currency: string;
  concludedAt: Date;
  /** Last day of the legal period, `null` for a parcel not shipped yet. */
  until: Date | null;
}

/** Tells if a period still accepts a request, extra days included. */
function isOpen(until: Date | null, now: Date): boolean {
  if (!until) return true;
  const endOfDay = new Date(until).setUTCHours(23, 59, 59, 999);
  return now.getTime() <= endOfDay + extraDays * dayMs;
}

/**
 * Lists the purchases that an organization can withdraw from. The right belongs to individuals,
 * and a renewal does not open it again: the period of a subscription starts at its first payment,
 * or at its trial while nothing is paid.
 */
export async function listContracts(
  db: Database,
  organizationId: string,
  now = new Date(),
): Promise<Contract[]> {
  const [[profile], orders, subscriptions, requests] = await db.batch([
    db
      .select({ type: billingProfile.type })
      .from(billingProfile)
      .where(eq(billingProfile.organizationId, organizationId)),
    db
      .select()
      .from(salesOrder)
      .where(eq(salesOrder.organizationId, organizationId))
      .orderBy(asc(salesOrder.createdAt)),
    db
      .select()
      .from(subscription)
      .where(
        and(
          eq(subscription.organizationId, organizationId),
          inArray(subscription.status, activeStatuses),
        ),
      ),
    db
      .select({ contractId: withdrawal.contractId })
      .from(withdrawal)
      .where(eq(withdrawal.organizationId, organizationId)),
  ]);
  if (profile?.type !== "individual") return [];

  // The bank already gave the money of a lost dispute back.
  const isPaid = (order: (typeof orders)[number]) =>
    order.status !== "refunded" && order.disputeStatus !== "lost";

  const products = orders
    .filter((order) => order.kind === "one_time" && isPaid(order))
    .map(({ id, item, amount, currency, createdAt, shippingAddress, shippedAt }) => ({
      id,
      item,
      amount,
      currency,
      concludedAt: createdAt,
      until: shippingAddress
        ? shippedAt && addDays(shippedAt, parcelDays)
        : addDays(createdAt, withdrawalDays),
    }));

  const sales = Map.groupBy(orders, (order) => order.subscriptionId);
  const trials = subscriptions
    .filter(({ id }) => !sales.has(id))
    .map(({ id, planId, currency, startedAt }) => ({
      id,
      item: planId,
      amount: null,
      currency,
      concludedAt: startedAt,
      until: addDays(startedAt, withdrawalDays),
    }));
  const plans = [...sales].flatMap(([id, [first, ...renewals]]) =>
    id && first && [first, ...renewals].some(isPaid)
      ? {
          id,
          item: first.item,
          amount: first.amount,
          currency: first.currency,
          concludedAt: first.createdAt,
          until: addDays(first.createdAt, withdrawalDays),
        }
      : [],
  );

  const requested = new Set(requests.map(({ contractId }) => contractId));
  return [...trials, ...plans, ...products].filter(
    ({ id, until }) => !requested.has(id) && isOpen(until, now),
  );
}

/** Condition that links a withdrawal to the sales that it cancels. */
export const isWithdrawnSale = or(
  eq(withdrawal.contractId, salesOrder.id),
  eq(withdrawal.contractId, salesOrder.subscriptionId),
);

type Withdrawal = typeof withdrawal.$inferSelect;

interface WithdrawalRequest {
  organizationId: string;
  contractId: string;
  name: string;
  email: string;
  locale: Locale;
}

/**
 * Records a withdrawal, then confirms it by email and ends the subscription. The request counts
 * once it is recorded: what fails after that is tried again by the daily job. The refund waits for
 * an admin. Throws `withdrawal.not_available` when the purchase is unknown, too old or withdrawn.
 */
export async function requestWithdrawal(env: Env, db: Database, request: WithdrawalRequest) {
  const contract = (await listContracts(db, request.organizationId)).find(
    ({ id }) => id === request.contractId,
  );
  const [saved] = contract
    ? await db
        .insert(withdrawal)
        .values({ ...request, item: contract.item, concludedAt: contract.concludedAt })
        .onConflictDoNothing()
        .returning()
    : [];
  if (!saved) throw new ApiError(409, "withdrawal.not_available");
  await completeWithdrawal(env, db, saved);
}

/** Does what remains after a request. A failure is reported and left to the next daily job. */
async function completeWithdrawal(env: Env, db: Database, request: Withdrawal): Promise<void> {
  const results = await Promise.allSettled([
    acknowledge(env, db, request),
    endSubscription(env, db, request.contractId),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      await reportError(db, result.reason, { method: "JOB", route: "completeWithdrawal" });
    }
  }
}

/** Emails the receipt and the support team, unless both already left. */
async function acknowledge(env: Env, db: Database, request: Withdrawal): Promise<void> {
  if (request.acknowledgedAt) return;
  const refundBy = getRefundLimit(request.createdAt);
  await sendEmail(env, request.email, withdrawalReceiptEmail({ ...request, refundBy }));
  await notifySupport(env, request, "new");
  await db
    .update(withdrawal)
    .set({ acknowledgedAt: new Date() })
    .where(eq(withdrawal.id, request.id));
}

/** Tells the support team that a refund is due, the first time or as a reminder. */
function notifySupport(env: Env, request: Withdrawal, kind: "new" | "reminder"): Promise<void> {
  const url = `${getUrls(getEnvironment(env.ENVIRONMENT)).app}/admin/orders`;
  const refundBy = getRefundLimit(request.createdAt);
  return sendEmail(
    env,
    site.supportEmail,
    withdrawalNoticeEmail({ ...request, refundBy, url }, kind),
  );
}

/** Ends a withdrawn subscription in Stripe at once. Does nothing for a product paid once. */
async function endSubscription(env: Env, db: Database, contractId: string): Promise<void> {
  const [active] = await db
    .select({ id: subscription.id })
    .from(subscription)
    .where(and(eq(subscription.id, contractId), inArray(subscription.status, activeStatuses)));
  if (!active) return;
  const stripe = createStripe(env);
  const current = await stripe.subscriptions.retrieve(active.id);
  // Stripe refuses to cancel twice, which happens when the first answer was lost.
  if (current.status !== "canceled") await stripe.subscriptions.cancel(active.id);
  await syncSubscription(db, stripe, active.id);
}

/**
 * Daily job: completes the requests that a failure interrupted, and reminds the support team of
 * the refunds still due after 10 days. Each reminder leaves once.
 */
export async function followWithdrawals(env: Env, db: Database, now: Date): Promise<void> {
  const interrupted = await db
    .selectDistinct({ request: withdrawal })
    .from(withdrawal)
    .leftJoin(
      subscription,
      and(eq(subscription.id, withdrawal.contractId), inArray(subscription.status, activeStatuses)),
    )
    .where(or(isNull(withdrawal.acknowledgedAt), eq(subscription.id, withdrawal.contractId)));
  for (const { request } of interrupted) await completeWithdrawal(env, db, request);

  const late = await db
    .selectDistinct({ request: withdrawal })
    .from(withdrawal)
    .innerJoin(salesOrder, isWithdrawnSale)
    .where(
      and(
        isNull(withdrawal.remindedAt),
        lt(withdrawal.createdAt, addDays(now, -reminderDays)),
        ne(salesOrder.status, "refunded"),
      ),
    );
  for (const { request } of late) {
    await notifySupport(env, request, "reminder");
    await db.update(withdrawal).set({ remindedAt: now }).where(eq(withdrawal.id, request.id));
  }
}
