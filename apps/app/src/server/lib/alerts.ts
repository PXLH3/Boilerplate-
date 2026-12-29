import { getEnvironment, getUrls } from "@repo/config/site";
import type { Database } from "@repo/db";
import { alert, backupRun, errorLog, stripeEvent, user } from "@repo/db/schema";
import { and, count, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { alertEmail, type Problem } from "../emails/alert.ts";
import { getAdminEmails } from "./admin.ts";
import { getUserLocale } from "./auth.ts";
import { sendEmail } from "./email.ts";

const hourMs = 60 * 60 * 1000;

/** A night can fail: the admins hear about the backup when a second one is missing too. */
const backupDelayMs = 50 * hourMs;

/** Where an error happened: the method and the pattern of a route, or the kind and name of a job. */
interface ErrorSource {
  method: string;
  route: string;
}

/**
 * Saves an unexpected error for the admin panel and the next alert. Its message goes only to the
 * console, because it could hold personal data. Never throws.
 */
export async function reportError(
  db: Database,
  error: unknown,
  source: ErrorSource,
): Promise<void> {
  console.error(error);
  try {
    const name = error instanceof Error ? error.name : "Error";
    await db.insert(errorLog).values({ ...source, name });
  } catch (failure) {
    console.error("The error was not saved", failure);
  }
}

/**
 * Counts the errors and the badly processed payments of a period, the most frequent first. Adds
 * the backup when it became late during that period, so that it is told once.
 */
async function findProblems(db: Database, after: Date, until: Date): Promise<Problem[]> {
  const [errors, payments, [backup]] = await db.batch([
    db
      .select({
        method: errorLog.method,
        route: errorLog.route,
        name: errorLog.name,
        times: count(),
      })
      .from(errorLog)
      .where(and(gt(errorLog.createdAt, after), lte(errorLog.createdAt, until)))
      .groupBy(errorLog.method, errorLog.route, errorLog.name)
      .orderBy(desc(count())),
    db
      .select({ type: stripeEvent.type, times: count() })
      .from(stripeEvent)
      .where(
        and(
          eq(stripeEvent.status, "failed"),
          gt(stripeEvent.updatedAt, after),
          lte(stripeEvent.updatedAt, until),
        ),
      )
      .groupBy(stripeEvent.type)
      .orderBy(desc(count())),
    db.select().from(backupRun).orderBy(desc(backupRun.finishedAt)).limit(1),
  ]);
  const lateAt = backup && new Date(backup.finishedAt.getTime() + backupDelayMs);
  return [
    ...(backup && lateAt && lateAt > after && lateAt <= until
      ? [{ what: `WORKFLOW backup-files: last success on ${backup.day}`, times: 1 }]
      : []),
    ...payments.map(({ type, times }) => ({ what: `Stripe ${type}`, times })),
    ...errors.map(({ method, route, name, times }) => ({
      what: `${method} ${route}: ${name}`,
      times,
    })),
  ];
}

/**
 * Emails the admins what went wrong since the last alert, at most once per hour. Runs every ten
 * minutes: a problem that comes too soon after an alert waits for the next one. Does nothing
 * without an address in `ADMIN_EMAILS`.
 */
export async function sendAlerts(env: Env, db: Database, now: Date): Promise<void> {
  const admins = getAdminEmails(env);
  if (admins.length === 0) return;
  const [last] = await db.select().from(alert).orderBy(desc(alert.createdAt)).limit(1);
  if (last && now.getTime() - last.createdAt.getTime() < hourMs) return;

  const problems = await findProblems(
    db,
    last?.createdAt ?? new Date(now.getTime() - 24 * hourMs),
    now,
  );
  if (problems.length === 0) return;

  const accounts = await db
    .select({ email: sql<string>`lower(${user.email})`, locale: user.locale })
    .from(user)
    .where(inArray(sql`lower(${user.email})`, admins));
  const url = `${getUrls(getEnvironment(env.ENVIRONMENT)).app}/admin/system`;
  for (const admin of admins) {
    const locale = getUserLocale(accounts.find(({ email }) => email === admin) ?? {});
    await sendEmail(env, admin, alertEmail(locale, problems, url));
  }
  // Saved last: when an email fails, the next run tries again.
  await db.insert(alert).values({ createdAt: now });
}
