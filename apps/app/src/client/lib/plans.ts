import type { Interval } from "@repo/config/plans";
import { m } from "@repo/i18n/messages";

/** Translated billing interval, such as "per month". */
export const intervalNames: Record<Interval, () => string> = {
  month: m.interval_month,
  year: m.interval_year,
};
