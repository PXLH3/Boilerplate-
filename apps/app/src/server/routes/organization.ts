import { createRoute, z } from "@hono/zod-openapi";
import { features } from "@repo/config/features";
import { member, organization } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { confirmIdentity, emptyOrganizations } from "../lib/deletion.ts";
import { ApiError } from "../lib/errors.ts";
import { createRouter, errorResponses, json, jsonBody, okSchema } from "../lib/router.ts";
import { denyImpersonation, isOwner, requireMember, requireSession } from "../middleware/auth.ts";

/**
 * Deletion of the active organization. Everything else about teams is under
 * `/api/auth/organization`, but Better Auth would leave the payments and the files behind.
 */
export const organizationRoutes = createRouter().openapi(
  createRoute({
    method: "delete",
    path: "/",
    summary: "Delete the active organization, its files and its subscription, for all its members",
    middleware: [requireSession, denyImpersonation, requireMember] as const,
    request: {
      body: jsonBody(
        z.object({
          /** The one on screen: another tab can change the active organization meanwhile. */
          organizationId: z.string(),
          // Empty for an account without password, which must then have just signed in.
          password: z.string(),
        }),
      ),
    },
    responses: { 200: json(okSchema, "The organization is deleted"), ...errorResponses },
  }),
  async (c) => {
    if (!features.teams) throw new ApiError(404, "not_found");
    const { db, user, membership } = c.var;
    const { organizationId } = membership;
    const body = c.req.valid("json");
    if (body.organizationId !== organizationId) {
      throw new ApiError(409, "organization.not_active");
    }
    if (!isOwner(membership.role)) throw new ApiError(403, "auth.forbidden");
    const memberships = await db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.userId, user.id))
      .limit(2);
    // Someone who leaves for good deletes their account, which also removes their own data.
    if (memberships.length < 2) throw new ApiError(409, "organization.only_one");

    await confirmIdentity(c.var, c.req.raw.headers, body.password);
    await emptyOrganizations(c.env, db, [organizationId]);
    // The tables that depend on it, the ones of `packages/db/saas` included, follow by their
    // foreign keys.
    await db.delete(organization).where(eq(organization.id, organizationId));
    return c.json({ ok: true as const }, 200);
  },
);
