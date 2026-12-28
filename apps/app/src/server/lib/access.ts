import { products } from "@repo/config/commerce";
import { type PlanId, plans } from "@repo/config/plans";
import type { Database } from "@repo/db";
import { freeAccess, type SubscriptionStatus, salesOrder, subscription } from "@repo/db/schema";
import { and, eq, gt, inArray, isNull, ne, or } from "drizzle-orm";

/** Statuses that give access. `past_due` does too, while Stripe retries the card. */
export const activeStatuses: SubscriptionStatus[] = ["active", "trialing", "past_due"];

/**
 * Decides which plan an organization has: the highest one among its Stripe subscription, the
 * lifetime products it bought and still paid for, and the free access offered by an admin,
 * otherwise `free`. Nothing else may decide it.
 */
export async function getActivePlan(
  db: Database,
  organizationId: string,
  now = new Date(),
): Promise<PlanId> {
  const [subscriptions, offers, purchases] = await db.batch([
    db
      .select({ planId: subscription.planId })
      .from(subscription)
      .where(
        and(
          eq(subscription.organizationId, organizationId),
          inArray(subscription.status, activeStatuses),
        ),
      ),
    db
      .select({ planId: freeAccess.planId })
      .from(freeAccess)
      .where(
        and(
          eq(freeAccess.organizationId, organizationId),
          isNull(freeAccess.revokedAt),
          gt(freeAccess.endsAt, now),
        ),
      ),
    db
      .select({ item: salesOrder.item })
      .from(salesOrder)
      .where(
        and(
          eq(salesOrder.organizationId, organizationId),
          eq(salesOrder.kind, "one_time"),
          ne(salesOrder.status, "refunded"),
          // The bank gave the money back to the buyer.
          or(isNull(salesOrder.disputeStatus), ne(salesOrder.disputeStatus, "lost")),
        ),
      ),
  ]);
  const active = new Set<PlanId>([...subscriptions, ...offers].map(({ planId }) => planId));
  for (const { item } of purchases) {
    const plan = products.find((product) => product.id === item)?.plan;
    if (plan) active.add(plan);
  }
  return plans.findLast(({ id }) => active.has(id))?.id ?? "free";
}
