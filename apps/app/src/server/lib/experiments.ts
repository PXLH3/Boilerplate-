import type { Database } from "@repo/db";
import { experiment, experimentVisitor } from "@repo/db/schema";
import { and, count, eq, isNull, sql, sum } from "drizzle-orm";
import { sha256 } from "./hash.ts";

/** Robots are neither shown a version nor counted. */
const robots = /bot|crawl|spider|slurp|preview|headless|lighthouse/i;

/** The running test of a language, if there is one. */
export async function findRunning(db: Database, locale: string) {
  const [running] = await db
    .select()
    .from(experiment)
    .where(and(eq(experiment.locale, locale), isNull(experiment.stoppedAt)));
  return running;
}

interface Visit {
  secret: string;
  ip: string;
  userAgent: string;
}

/**
 * Identifies a visitor for one test without any cookie: a hash keyed by a server secret, so that
 * nobody can find the address back. `null` for a robot.
 */
export async function visitorHash(
  experimentId: string,
  { secret, ip, userAgent }: Visit,
): Promise<string | null> {
  if (!userAgent || robots.test(userAgent)) return null;
  return sha256(`${secret}:${experimentId}:${ip}:${userAgent}`);
}

/** Views and clicks of each version of a test, read from its visitors. */
export async function countVisitors(db: Database, experimentId: string, versions: number) {
  const rows = await db
    .select({
      variant: experimentVisitor.variant,
      views: count(),
      clicks: sum(sql`${experimentVisitor.clicked}`).mapWith(Number),
    })
    .from(experimentVisitor)
    .where(eq(experimentVisitor.experimentId, experimentId))
    .groupBy(experimentVisitor.variant);
  return Array.from({ length: versions }, (_, variant) => {
    const row = rows.find((candidate) => candidate.variant === variant);
    return { views: row?.views ?? 0, clicks: row?.clicks ?? 0 };
  });
}
