import { createRoute, z } from "@hono/zod-openapi";
import { auditActions, auditLog, auditTargets, user } from "@repo/db/schema";
import { desc, eq, lt } from "drizzle-orm";
import { createRouter, dateSchema, errorResponses, json } from "../../lib/router.ts";

const pageSize = 50;

const entrySchema = z
  .object({
    id: z.string(),
    /** Email of the admin, or `null` once that account is deleted. */
    actorEmail: z.string().nullable(),
    action: z.enum(auditActions),
    targetType: z.enum(auditTargets),
    targetId: z.string(),
    details: z.record(z.string(), z.string()).nullable(),
    createdAt: dateSchema,
  })
  .openapi("AuditEntry");

/** Admin actions, newest first. Read only: no route edits or deletes the log. */
export const adminAuditLogRoutes = createRouter().openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "List the admin actions",
    request: { query: z.object({ before: dateSchema.optional() }) },
    responses: {
      200: json(z.array(entrySchema), `Up to ${pageSize} actions older than \`before\``),
      ...errorResponses,
    },
  }),
  async (c) => {
    const { before } = c.req.valid("query");
    const rows = await c.var.db
      .select({
        id: auditLog.id,
        actorEmail: user.email,
        action: auditLog.action,
        targetType: auditLog.targetType,
        targetId: auditLog.targetId,
        details: auditLog.details,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .leftJoin(user, eq(user.id, auditLog.actorId))
      .where(before ? lt(auditLog.createdAt, new Date(before)) : undefined)
      .orderBy(desc(auditLog.createdAt))
      .limit(pageSize);
    return c.json(
      rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
      200,
    );
  },
);
