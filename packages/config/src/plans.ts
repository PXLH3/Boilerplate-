/** Billing intervals sold on the pricing page. */
export const intervals = ["month", "year"] as const;
export type Interval = (typeof intervals)[number];

export const planIds = ["free", "pro"] as const;
export type PlanId = (typeof planIds)[number];

/** A plan. Its name and description are translated in `packages/i18n`. */
export interface Plan {
  id: PlanId;
  /**
   * Displayed prices, in cents, without tax. `null` for the free plan.
   * Stripe charges the price whose lookup key is `<plan>_<interval>`, such as `pro_month`:
   * keep both amounts equal.
   */
  prices: Record<Interval, number> | null;
  limits: {
    storageBytes: number;
    /**
     * People in one organization, pending invitations included. 100 at most: the team page shows no
     * more. When a plan gets smaller nobody is removed, only new people are refused. Not used
     * without `features.teams`.
     */
    members: number;
  };
}

/** Plans from the lowest to the highest. This order decides which one wins when two are active. */
export const plans: readonly Plan[] = [
  { id: "free", prices: null, limits: { storageBytes: 50 * 1024 * 1024, members: 1 } },
  {
    id: "pro",
    prices: { month: 1900, year: 19000 },
    limits: { storageBytes: 10 * 1024 * 1024 * 1024, members: 10 },
  },
];

/** Plans that can be bought or offered. */
export const paidPlanIds = ["pro"] as const satisfies readonly PlanId[];
export type PaidPlanId = (typeof paidPlanIds)[number];

/** Returns a plan by its id. */
export function getPlan(id: PlanId): Plan {
  const plan = plans.find((candidate) => candidate.id === id);
  if (!plan) throw new Error(`Unknown plan: ${id}`);
  return plan;
}

/** Stripe lookup key of a plan and an interval. The same key works in test and live mode. */
export function getLookupKey(planId: PaidPlanId, interval: Interval): string {
  return `${planId}_${interval}`;
}

/** Finds the plan sold under a Stripe lookup key, or `null` when the key is not ours. */
export function getPlanIdByLookupKey(lookupKey: string | null): PaidPlanId | null {
  return paidPlanIds.find((id) => intervals.some((i) => getLookupKey(id, i) === lookupKey)) ?? null;
}
