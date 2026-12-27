import type { Interval, PlanId } from "@repo/config/plans";
import { m } from "@repo/i18n/messages";

/** Translated name of each plan. */
export const planNames: Record<PlanId, () => string> = {
  free: m.plan_free_name,
  pro: m.plan_pro_name,
};

/** Translated billing interval, such as "per month". */
export const intervalNames: Record<Interval, () => string> = {
  month: m.interval_month,
  year: m.interval_year,
};
