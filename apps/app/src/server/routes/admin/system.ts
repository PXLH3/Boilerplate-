import { createRoute, z } from "@hono/zod-openapi";
import {
  backupRun,
  emailLog,
  emailStatuses,
  errorLog,
  file,
  newsletterSubscriber,
  organization,
  stripeEvent,
  subscription,
  subscriptionStatuses,
  user,
} from "@repo/db/schema";
import { count, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { createRouter, dateSchema, errorResponses, json } from "../../lib/router.ts";

/** Rows shown by each list. */
const listSize = 100;

const systemSchema = z
  .object({
    /** Time to answer one query, measured by the Worker. */
    databaseMs: z.number(),
    users: z.number(),
    files: z.number(),
    storedBytes: z.number(),
    emails24h: z.number(),
    errors24h: z.number(),
    failedWebhooks: z.number(),
    /** Last backup of the files that reached its end, `null` before the first one. */
    backup: z.object({ finishedAt: dateSchema, files: z.number(), bytes: z.number() }).nullable(),
    errors: z.array(
      z.object({
        id: z.string(),
        method: z.string(),
        route: z.string(),
        name: z.string(),
        createdAt: dateSchema,
      }),
    ),
  })
  .openapi("AdminSystem");

/** Health of the service, emails and subscriptions. All read only. */
export const adminSystemRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/system",
      summary: "Get the health of the service and its latest errors",
      responses: { 200: json(systemSchema, "Health"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const start = Date.now();
      await db.run(sql`select 1`);
      const databaseMs = Date.now() - start;
      const [[users], [stored], [emails], [errors], [webhooks], latest, [backup]] = await db.batch([
        db.select({ value: count() }).from(user),
        db
          .select({ value: count(), bytes: sql<number>`coalesce(sum(${file.size}), 0)` })
          .from(file),
        db.select({ value: count() }).from(emailLog).where(gt(emailLog.createdAt, since)),
        db.select({ value: count() }).from(errorLog).where(gt(errorLog.createdAt, since)),
        db.select({ value: count() }).from(stripeEvent).where(eq(stripeEvent.status, "failed")),
        db.select().from(errorLog).orderBy(desc(errorLog.createdAt)).limit(listSize),
        db.select().from(backupRun).orderBy(desc(backupRun.finishedAt)).limit(1),
      ]);
      return c.json(
        {
          databaseMs,
          users: users?.value ?? 0,
          files: stored?.value ?? 0,
          storedBytes: stored?.bytes ?? 0,
          emails24h: emails?.value ?? 0,
          errors24h: errors?.value ?? 0,
          failedWebhooks: webhooks?.value ?? 0,
          backup: backup
            ? {
                finishedAt: backup.finishedAt.toISOString(),
                files: backup.files,
                bytes: backup.bytes,
              }
            : null,
          errors: latest.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/emails",
      summary: "List the latest emails",
      responses: {
        200: json(
          z.array(
            z.object({
              id: z.string(),
              recipient: z.string(),
              subject: z.string(),
              status: z.enum(emailStatuses),
              createdAt: dateSchema,
            }),
          ),
          "Newest first",
        ),
        ...errorResponses,
      },
    }),
    async (c) => {
      const rows = await c.var.db
        .select()
        .from(emailLog)
        .orderBy(desc(emailLog.createdAt))
        .limit(listSize);
      return c.json(
        rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/subscriptions",
      summary: "List the latest subscriptions",
      responses: {
        200: json(
          z.array(
            z.object({
              id: z.string(),
              organizationName: z.string(),
              planId: z.string(),
              status: z.enum(subscriptionStatuses),
              interval: z.string(),
              amount: z.number(),
              currency: z.string(),
              currentPeriodEnd: dateSchema,
            }),
          ),
          "Newest first",
        ),
        ...errorResponses,
      },
    }),
    async (c) => {
      const rows = await c.var.db
        .select({
          id: subscription.id,
          organizationName: organization.name,
          planId: subscription.planId,
          status: subscription.status,
          interval: subscription.interval,
          amount: subscription.amount,
          currency: subscription.currency,
          currentPeriodEnd: subscription.currentPeriodEnd,
        })
        .from(subscription)
        .innerJoin(organization, eq(organization.id, subscription.organizationId))
        .orderBy(desc(subscription.startedAt))
        .limit(listSize);
      return c.json(
        rows.map((row) => ({ ...row, currentPeriodEnd: row.currentPeriodEnd.toISOString() })),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/subscribers",
      summary: "List the confirmed addresses of the newsletter",
      responses: {
        200: json(
          z.array(z.object({ email: z.string(), locale: z.string(), confirmedAt: dateSchema })),
          "Newest first",
        ),
        ...errorResponses,
      },
    }),
    async (c) => {
      const rows = await c.var.db
        .select()
        .from(newsletterSubscriber)
        .where(isNotNull(newsletterSubscriber.confirmedAt))
        .orderBy(desc(newsletterSubscriber.confirmedAt))
        .limit(5000);
      return c.json(
        rows.map(({ email, locale, confirmedAt }) => ({
          email,
          locale,
          confirmedAt: (confirmedAt as Date).toISOString(),
        })),
        200,
      );
    },
  );
