import { type ActivationAction, activationAction } from "@repo/config/activation";
import { site } from "@repo/config/site";
import type { Database } from "@repo/db";
import { activation, kpiDaily, subscription, user } from "@repo/db/schema";
import { and, count, countDistinct, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";

const dayMs = 24 * 60 * 60 * 1000;

/** Statuses that bring revenue. A trial is not paid yet. */
const payingStatuses = ["active", "past_due"] as const;
/** Statuses of a checkout that never became a customer. */
const neverStarted = sql`${subscription.status} NOT IN ('incomplete', 'incomplete_expired')`;

/** Saves the first activation of an organization. Does nothing for any other action. */
export async function recordActivation(
  db: Database,
  organizationId: string,
  action: ActivationAction,
): Promise<void> {
  if (action !== activationAction) return;
  await db.insert(activation).values({ organizationId, action }).onConflictDoNothing();
}

/**
 * Monthly recurring revenue, in cents, and number of paying organizations.
 * MRR = sum of paying subscriptions, with a yearly amount divided by 12. Free access, trials,
 * discounts, taxes and other currencies are left out. Stripe stays the reference for revenue.
 */
function revenueQuery(db: Database) {
  return db
    .select({
      mrr: sql<number>`CAST(ROUND(COALESCE(SUM(CASE ${subscription.interval}
        WHEN 'year' THEN ${subscription.amount} / 12.0 ELSE ${subscription.amount} END), 0)) AS INTEGER)`,
      subscribers: countDistinct(subscription.organizationId),
    })
    .from(subscription)
    .where(
      and(
        inArray(subscription.status, [...payingStatuses]),
        eq(subscription.currency, site.currency),
      ),
    );
}

/** Subscriptions that ended in a period, whatever the reason. */
function canceledQuery(db: Database, from: Date, to: Date) {
  return db
    .select({ value: count() })
    .from(subscription)
    .where(and(gte(subscription.endedAt, from), lt(subscription.endedAt, to), neverStarted));
}

/** Accounts created in a period, verified or not. */
function signupsQuery(db: Database, from: Date, to: Date) {
  return db
    .select({ value: count() })
    .from(user)
    .where(and(gte(user.createdAt, from), lt(user.createdAt, to)));
}

/** Accounts created in a period whose personal organization did the activation action since. */
function activatedQuery(db: Database, from: Date, to: Date) {
  return db
    .select({ value: count() })
    .from(user)
    .innerJoin(activation, eq(activation.organizationId, sql`'personal-' || ${user.id}`))
    .where(and(gte(user.createdAt, from), lt(user.createdAt, to)));
}

/**
 * Computes the KPIs of the last 30 days.
 * - churnRate = subscriptions that ended in the period / subscriptions running at its start.
 * - activationRate = signups of the period that did the activation action / signups of the period.
 * A rate is `null` when nothing can be divided.
 */
export async function computeKpis(db: Database, now = new Date()) {
  const from = new Date(now.getTime() - 30 * dayMs);
  const [[revenue], [canceled], [signups], [activated], [runningAtStart]] = await db.batch([
    revenueQuery(db),
    canceledQuery(db, from, now),
    signupsQuery(db, from, now),
    activatedQuery(db, from, now),
    db
      .select({ value: count() })
      .from(subscription)
      .where(
        and(
          lt(subscription.startedAt, from),
          or(isNull(subscription.endedAt), gte(subscription.endedAt, from)),
          neverStarted,
        ),
      ),
  ]);
  const rate = (part = 0, total = 0) => (total === 0 ? null : part / total);
  return {
    mrr: revenue?.mrr ?? 0,
    subscribers: revenue?.subscribers ?? 0,
    canceled: canceled?.value ?? 0,
    churnRate: rate(canceled?.value, runningAtStart?.value),
    signups: signups?.value ?? 0,
    activated: activated?.value ?? 0,
    activationRate: rate(activated?.value, signups?.value),
  };
}

/**
 * Saves the KPIs of the UTC day before `now`. Revenue is the one at the time of the run, and the
 * other values count that day only. Running it twice overwrites the same row.
 */
export async function saveDailyKpis(db: Database, now = new Date()): Promise<void> {
  const to = new Date(Math.floor(now.getTime() / dayMs) * dayMs);
  const from = new Date(to.getTime() - dayMs);
  const [[revenue], [canceled], [signups], [activated]] = await db.batch([
    revenueQuery(db),
    canceledQuery(db, from, to),
    signupsQuery(db, from, to),
    activatedQuery(db, from, to),
  ]);
  const values = {
    mrr: revenue?.mrr ?? 0,
    subscribers: revenue?.subscribers ?? 0,
    canceled: canceled?.value ?? 0,
    signups: signups?.value ?? 0,
    activated: activated?.value ?? 0,
    createdAt: now,
  };
  await db
    .insert(kpiDaily)
    .values({ date: from.toISOString().slice(0, 10), ...values })
    .onConflictDoUpdate({ target: kpiDaily.date, set: values });
}
