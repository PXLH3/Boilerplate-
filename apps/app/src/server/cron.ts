import { schedules } from "@repo/config/schedules";
import { createDatabase, type Database } from "@repo/db";
import { alert, backupRun, emailLog, errorLog, newsletterSubscriber } from "@repo/db/schema";
import { and, isNull, lt } from "drizzle-orm";
import { reportError, sendAlerts } from "./lib/alerts.ts";
import { purgeFreeClaims } from "./lib/free-use.ts";
import { saveDailyKpis } from "./lib/metrics.ts";
import { followWithdrawals } from "./lib/withdrawals.ts";

const dayMs = 24 * 60 * 60 * 1000;

/**
 * Deletes old logs: emails after 90 days, errors, alerts and backup results after 30, unconfirmed
 * subscriptions after 7.
 */
export async function purgeLogs(db: Database, now: Date): Promise<void> {
  const daysAgo = (days: number) => new Date(now.getTime() - days * dayMs);
  await db.batch([
    db.delete(emailLog).where(lt(emailLog.createdAt, daysAgo(90))),
    db.delete(errorLog).where(lt(errorLog.createdAt, daysAgo(30))),
    db.delete(alert).where(lt(alert.createdAt, daysAgo(30))),
    db.delete(backupRun).where(lt(backupRun.finishedAt, daysAgo(30))),
    db
      .delete(newsletterSubscriber)
      .where(
        and(
          isNull(newsletterSubscriber.confirmedAt),
          lt(newsletterSubscriber.createdAt, daysAgo(7)),
        ),
      ),
  ]);
}

/** Runs one job. Its failure is reported, and does not stop the next one. */
async function runJob(db: Database, name: string, job: () => Promise<void>): Promise<void> {
  try {
    await job();
  } catch (error) {
    await reportError(db, error, { method: "CRON", route: name });
  }
}

/**
 * Runs the job of a schedule. Each day: saves the KPIs of the day before, purges the old logs and
 * the old claims of the free plan, and follows the withdrawals. Every ten minutes: sends the alerts.
 */
export async function handleScheduled(controller: ScheduledController, env: Env): Promise<void> {
  const db = createDatabase(env.DB);
  const now = new Date(controller.scheduledTime);
  if (controller.cron === schedules.alerts) {
    // Not reported when it fails: it would add a line every ten minutes, that nobody receives.
    return sendAlerts(env, db, now);
  }
  await runJob(db, "saveDailyKpis", () => saveDailyKpis(db, now));
  await runJob(db, "purgeLogs", () => purgeLogs(db, now));
  await runJob(db, "purgeFreeClaims", () => purgeFreeClaims(db, now));
  await runJob(db, "followWithdrawals", () => followWithdrawals(env, db, now));
}
