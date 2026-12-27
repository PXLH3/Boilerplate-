import { type PlanId, plans } from "@repo/config/plans";
import type { Database } from "@repo/db";
import { freeAccess, type SubscriptionStatus, subscription } from "@repo/db/schema";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";

/** Statuses that give access. `past_due` does too, while Stripe retries the card. */
export const activeStatuses: SubscriptionStatus[] = ["active", "trialing", "past_due"];

/**
 * Decides which plan an organization has: the highest one among its Stripe subscription and the
 * free access offered by an admin, otherwise `free`. Nothing else may decide it.
 */
export async function getActivePlan(
  db: Database,
  organizationId: string,
  now = new Date(),
): Promise<PlanId> {
  const [subscriptions, offers] = await db.batch([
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
  ]);
  const active = new Set<PlanId>([...subscriptions, ...offers].map(({ planId }) => planId));
  return plans.findLast(({ id }) => active.has(id))?.id ?? "free";
}
