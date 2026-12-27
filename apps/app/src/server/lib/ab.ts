/** Statistics of the A/B tests, shared by the server and the admin panel. */

export const maxVersions = 4;
/** Improvement that a test must be able to see: 20 % more clicks. */
export const lift = 0.2;

export interface Count {
  views: number;
  clicks: number;
}

/** 95 % threshold, tightened when several versions are compared with A (Bonferroni). */
const zAlpha = (versions: number) =>
  [1.96, 2.241, 2.394][Math.min(Math.max(versions, 2), maxVersions) - 2] ?? 2.394;

/** Views that each version needs, for a power of 80 %. */
export function sampleSize(baseRate: number, versions: number): number {
  const improved = Math.min(0.99, baseRate * (1 + lift));
  const mean = (baseRate + improved) / 2;
  const n =
    (zAlpha(versions) * Math.sqrt(2 * mean * (1 - mean)) +
      0.8416 * Math.sqrt(baseRate * (1 - baseRate) + improved * (1 - improved))) **
    2;
  return Math.ceil(n / (improved - baseRate) ** 2);
}

export const rate = ({ views, clicks }: Count) => (views ? Math.min(1, clicks / views) : 0);

/** 95 % margin of the rate (Wilson interval). */
export function interval(count: Count): [number, number] {
  const { views } = count;
  if (!views) return [0, 1];
  const z2 = 1.96 ** 2;
  const p = rate(count);
  const centre = p + z2 / (2 * views);
  const half = 1.96 * Math.sqrt((p * (1 - p)) / views + z2 / (4 * views ** 2));
  return [
    Math.max(0, (centre - half) / (1 + z2 / views)),
    Math.min(1, (centre + half) / (1 + z2 / views)),
  ];
}

export type Conclusion =
  { state: "waiting"; missing: number } | { state: "better"; version: number } | { state: "keep" };

/** What to do. No winner is named before each version has its sample. */
export function conclude(counts: Count[], target: number): Conclusion {
  const smallest = Math.min(...counts.map((count) => count.views));
  if (smallest < target) return { state: "waiting", missing: target - smallest };
  const [first, ...others] = counts;
  if (!first) return { state: "keep" };
  let version = 0;
  let best = first;
  for (const [index, count] of others.entries()) {
    if (rate(count) > rate(best)) {
      best = count;
      version = index + 1;
    }
  }
  if (version === 0) return { state: "keep" };
  const pooled = (rate(first) * first.views + rate(best) * best.views) / (first.views + best.views);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / first.views + 1 / best.views));
  const sure = error > 0 && (rate(best) - rate(first)) / error >= zAlpha(counts.length);
  return sure ? { state: "better", version } : { state: "keep" };
}
