import { createRoute, z } from "@hono/zod-openapi";
import { session } from "@repo/db/schema";
import { and, desc, eq, gt } from "drizzle-orm";
import { ApiError } from "../lib/errors.ts";
import { createRouter, dateSchema, errorResponses, json, okSchema } from "../lib/router.ts";
import { denyImpersonation, requireSession } from "../middleware/auth.ts";

const sessionSchema = z
  .object({
    id: z.string(),
    userAgent: z.string().nullable(),
    /** Better Auth writes it once per day at most. */
    lastUsedAt: dateSchema,
    /** The session of this request. */
    isCurrent: z.boolean(),
    /** An admin who signed in as this user, to help them. */
    isSupport: z.boolean(),
  })
  .openapi("Session");

/**
 * Devices where the user is signed in. The routes of Better Auth are not used for this, because
 * they give the browser the tokens of every session.
 */
export const sessionRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the open sessions of the signed-in user, the current one first",
      middleware: [requireSession] as const,
      responses: { 200: json(z.array(sessionSchema), "The open sessions"), ...errorResponses },
    }),
    async (c) => {
      const currentId = c.var.session.id;
      const rows = await c.var.db
        .select({
          id: session.id,
          userAgent: session.userAgent,
          updatedAt: session.updatedAt,
          impersonatedBy: session.impersonatedBy,
        })
        .from(session)
        .where(and(eq(session.userId, c.var.user.id), gt(session.expiresAt, new Date())))
        .orderBy(desc(eq(session.id, currentId)), desc(session.updatedAt));
      return c.json(
        rows.map(({ id, userAgent, updatedAt, impersonatedBy }) => ({
          id,
          userAgent,
          lastUsedAt: updatedAt.toISOString(),
          isCurrent: id === currentId,
          isSupport: impersonatedBy !== null,
        })),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      summary: "Sign out one device of the signed-in user, at once",
      middleware: [requireSession, denyImpersonation] as const,
      request: { params: z.object({ id: z.string() }) },
      responses: { 200: json(okSchema, "The device is signed out"), ...errorResponses },
    }),
    async (c) => {
      const deleted = await c.var.db
        .delete(session)
        .where(and(eq(session.id, c.req.valid("param").id), eq(session.userId, c.var.user.id)))
        .returning({ id: session.id });
      if (deleted.length === 0) throw new ApiError(404, "not_found");
      return c.json({ ok: true as const }, 200);
    },
  );
