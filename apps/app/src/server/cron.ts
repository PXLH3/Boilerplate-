import { createDatabase, type Database } from "@repo/db";
import { emailLog, errorLog, newsletterSubscriber } from "@repo/db/schema";
import { and, isNull, lt } from "drizzle-orm";
import { saveDailyKpis } from "./lib/metrics.ts";
import { followWithdrawals } from "./lib/withdrawals.ts";

const dayMs = 24 * 60 * 60 * 1000;

/** Deletes old logs: emails after 90 days, errors after 30, unconfirmed subscriptions after 7. */
export async function purgeLogs(db: Database, now: Date): Promise<void> {
  await db.batch([
    db.delete(emailLog).where(lt(emailLog.createdAt, new Date(now.getTime() - 90 * dayMs))),
    db.delete(errorLog).where(lt(errorLog.createdAt, new Date(now.getTime() - 30 * dayMs))),
    db
      .delete(newsletterSubscriber)
      .where(
        and(
          isNull(newsletterSubscriber.confirmedAt),
          lt(newsletterSubscriber.createdAt, new Date(now.getTime() - 7 * dayMs)),
        ),
      ),
  ]);
}

/** Daily job: saves the KPIs of the day before, purges the old logs and follows the withdrawals. */
export async function handleScheduled(controller: ScheduledController, env: Env): Promise<void> {
  const db = createDatabase(env.DB);
  const now = new Date(controller.scheduledTime);
  await saveDailyKpis(db, now);
  await purgeLogs(db, now);
  await followWithdrawals(env, db, now);
}
