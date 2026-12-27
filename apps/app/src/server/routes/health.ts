import { createRoute } from "@hono/zod-openapi";
import { sql } from "drizzle-orm";
import { createRouter, errorResponses, json, okSchema } from "../lib/router.ts";

/** Public check for monitoring: the Worker runs and the database answers. */
export const healthRoutes = createRouter().openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "Check that the API and the database answer",
    responses: { 200: json(okSchema, "Everything answers"), ...errorResponses },
  }),
  async (c) => {
    await c.var.db.run(sql`SELECT 1`);
    return c.json({ ok: true as const }, 200);
  },
);
