import { createRoute, z } from "@hono/zod-openapi";
import { getEnvironment, getUrls, locales } from "@repo/config/site";
import { experimentVisitor } from "@repo/db/schema";
import { and, eq } from "drizzle-orm";
import { ApiError } from "../lib/errors.ts";
import { findRunning, visitorHash } from "../lib/experiments.ts";
import { createRouter, errorResponses, json, okSchema } from "../lib/router.ts";

const testSchema = z
  .object({
    test: z.object({ title: z.string(), subtitle: z.string(), cta: z.string() }).nullable(),
  })
  .openapi("HomeTest");

const localeQuery = z.object({ locale: z.enum(locales) });

/** Only the public site may call these routes, from another origin than the app. */
function allowSite(env: Env, origin: string | undefined): string {
  const site = getUrls(getEnvironment(env.ENVIRONMENT)).web;
  if (origin !== site) throw new ApiError(403, "auth.forbidden");
  return site;
}

const visit = (env: Env, header: (name: string) => string | undefined) => ({
  secret: env.BETTER_AUTH_SECRET,
  ip: header("cf-connecting-ip") ?? "",
  userAgent: header("user-agent") ?? "",
});

/** A/B test of the home page of the public site. No cookie and no personal data. */
export const experimentRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/home",
      summary: "Get the version of the home page to show, and count the view",
      request: { query: localeQuery },
      responses: { 200: json(testSchema, "`null` without a running test"), ...errorResponses },
    }),
    async (c) => {
      c.header("access-control-allow-origin", allowSite(c.env, c.req.header("origin")));
      const { db } = c.var;
      const running = await findRunning(db, c.req.valid("query").locale);
      if (!running) return c.json({ test: null }, 200);
      const visitor = await visitorHash(
        running.id,
        visit(c.env, (name) => c.req.header(name)),
      );
      if (!visitor) return c.json({ test: null }, 200);
      // The same visitor always gets the same version, and counts once.
      const variant = Number.parseInt(visitor.slice(0, 8), 16) % running.variants.length;
      await db
        .insert(experimentVisitor)
        .values({
          experimentId: running.id,
          visitor,
          variant,
          day: new Date().toISOString().slice(0, 10),
        })
        .onConflictDoNothing();
      return c.json({ test: running.variants[variant] ?? null }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/home/click",
      summary: "Count a click on the main button of the home page",
      request: { query: localeQuery },
      responses: { 200: json(okSchema, "Counted once per visitor"), ...errorResponses },
    }),
    async (c) => {
      allowSite(c.env, c.req.header("origin"));
      const { db } = c.var;
      const running = await findRunning(db, c.req.valid("query").locale);
      const visitor =
        running &&
        (await visitorHash(
          running.id,
          visit(c.env, (name) => c.req.header(name)),
        ));
      if (running && visitor) {
        await db
          .update(experimentVisitor)
          .set({ clicked: true })
          .where(
            and(
              eq(experimentVisitor.experimentId, running.id),
              eq(experimentVisitor.visitor, visitor),
            ),
          );
      }
      return c.json({ ok: true as const }, 200);
    },
  );
