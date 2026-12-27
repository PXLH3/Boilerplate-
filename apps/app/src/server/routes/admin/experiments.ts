import { createRoute, z } from "@hono/zod-openapi";
import { locales } from "@repo/config/site";
import { experiment, experimentVisitor } from "@repo/db/schema";
import { m } from "@repo/i18n/messages";
import { and, asc, count, desc, eq, isNull, sql, sum } from "drizzle-orm";
import { conclude, interval, maxVersions, rate, sampleSize } from "../../lib/ab.ts";
import { auditEntry } from "../../lib/audit.ts";
import { ApiError } from "../../lib/errors.ts";
import { countVisitors } from "../../lib/experiments.ts";
import {
  createRouter,
  dateSchema,
  errorResponses,
  json,
  jsonBody,
  okSchema,
} from "../../lib/router.ts";

const textsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subtitle: z.string().trim().min(1).max(300),
  cta: z.string().trim().min(1).max(40),
});

const experimentSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    locale: z.string(),
    startedAt: dateSchema,
    stoppedAt: dateSchema.nullable(),
    target: z.number(),
    baseRate: z.number(),
    versions: z.array(
      textsSchema.extend({
        views: z.number(),
        clicks: z.number(),
        rate: z.number(),
        low: z.number(),
        high: z.number(),
      }),
    ),
    conclusion: z.discriminatedUnion("state", [
      z.object({ state: z.literal("waiting"), missing: z.number() }),
      z.object({ state: z.literal("better"), version: z.number() }),
      z.object({ state: z.literal("keep") }),
    ]),
    /** Visitors and clicks of each day, while the test runs. */
    days: z.array(z.object({ day: z.string(), views: z.number(), clicks: z.number() })),
  })
  .openapi("Experiment");

/** A/B tests of the home page: start, follow, stop, and their history. */
export const adminExperimentRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the tests, newest first, with the current texts of the home page",
      responses: {
        200: json(
          z.object({
            current: z.array(textsSchema.extend({ locale: z.enum(locales) })),
            tests: z.array(experimentSchema),
          }),
          "Tests",
        ),
        ...errorResponses,
      },
    }),
    async (c) => {
      const { db } = c.var;
      const rows = await db.select().from(experiment).orderBy(desc(experiment.startedAt)).limit(50);
      const tests = await Promise.all(
        rows.map(async (row) => {
          const counts = row.results ?? (await countVisitors(db, row.id, row.variants.length));
          const days = row.stoppedAt
            ? []
            : await db
                .select({
                  day: experimentVisitor.day,
                  views: count(),
                  clicks: sum(sql`${experimentVisitor.clicked}`).mapWith(Number),
                })
                .from(experimentVisitor)
                .where(eq(experimentVisitor.experimentId, row.id))
                .groupBy(experimentVisitor.day)
                .orderBy(asc(experimentVisitor.day));
          return {
            id: row.id,
            name: row.name,
            locale: row.locale,
            startedAt: row.startedAt.toISOString(),
            stoppedAt: row.stoppedAt?.toISOString() ?? null,
            target: row.target,
            baseRate: row.baseRate,
            versions: row.variants.map((texts, index) => {
              const version = counts[index] ?? { views: 0, clicks: 0 };
              const [low, high] = interval(version);
              return { ...texts, ...version, rate: rate(version), low, high };
            }),
            conclusion: conclude(counts, row.target),
            days,
          };
        }),
      );
      const current = locales.map((locale) => ({
        locale,
        title: m.home_heading({}, { locale }),
        subtitle: m.home_intro({}, { locale }),
        cta: m.home_cta({}, { locale }),
      }));
      return c.json({ current, tests }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      summary: "Start a test against the current texts",
      request: {
        body: jsonBody(
          z.object({
            name: z.string().trim().min(1).max(100),
            locale: z.enum(locales),
            baseRate: z.number().min(0.001).max(0.8),
            challengers: z
              .array(textsSchema)
              .min(1)
              .max(maxVersions - 1),
          }),
        ),
      },
      responses: { 200: json(okSchema, "The test runs"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { name, locale, baseRate, challengers } = c.req.valid("json");
      const [running] = await db
        .select({ id: experiment.id })
        .from(experiment)
        .where(isNull(experiment.stoppedAt));
      if (running) throw new ApiError(409, "experiment.already_running");
      const original = {
        title: m.home_heading({}, { locale }),
        subtitle: m.home_intro({}, { locale }),
        cta: m.home_cta({}, { locale }),
      };
      const variants = [original, ...challengers];
      const id = crypto.randomUUID();
      await db.batch([
        db.insert(experiment).values({
          id,
          name,
          locale,
          variants,
          baseRate,
          target: sampleSize(baseRate, variants.length),
        }),
        auditEntry(db, {
          actorId: c.var.user.id,
          action: "experiment.start",
          targetType: "experiment",
          targetId: id,
        }),
      ]);
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/stop",
      summary: "Stop a test, keep its totals and forget its visitors",
      request: { params: z.object({ id: z.string() }) },
      responses: { 200: json(okSchema, "The test is stopped"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { id } = c.req.valid("param");
      const [row] = await db
        .select()
        .from(experiment)
        .where(and(eq(experiment.id, id), isNull(experiment.stoppedAt)));
      if (!row) throw new ApiError(404, "not_found");
      const results = await countVisitors(db, id, row.variants.length);
      await db.batch([
        db.update(experiment).set({ stoppedAt: new Date(), results }).where(eq(experiment.id, id)),
        db.delete(experimentVisitor).where(eq(experimentVisitor.experimentId, id)),
        auditEntry(db, {
          actorId: c.var.user.id,
          action: "experiment.stop",
          targetType: "experiment",
          targetId: id,
        }),
      ]);
      return c.json({ ok: true as const }, 200);
    },
  );
