import { member } from "@repo/db/schema";
import { and, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { getDefaultOrganizationId } from "../lib/auth.ts";
import { ApiError } from "../lib/errors.ts";
import type { AppEnv } from "../lib/router.ts";

/** Requires a signed-in user and sets `user` and `session`. */
export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
  const result = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
  if (!result) throw new ApiError(401, "auth.unauthorized");
  c.set("user", result.user);
  c.set("session", result.session);
  await next();
});

/**
 * Sets `membership` from the active organization of the session. The role is read from the
 * database each time, so a removed member loses access at once and falls back to an organization
 * of their own. Runs after `requireSession`.
 */
export const requireMember = createMiddleware<AppEnv>(async (c, next) => {
  const { db, user, session } = c.var;
  const findRole = async (organizationId: string) => {
    const [row] = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.userId, user.id), eq(member.organizationId, organizationId)));
    return row?.role;
  };

  let organizationId = session.activeOrganizationId;
  let role = organizationId ? await findRole(organizationId) : undefined;
  if (!organizationId || !role) {
    organizationId = await getDefaultOrganizationId(db, user.id);
    role = await findRole(organizationId);
  }
  if (!role) throw new ApiError(403, "auth.forbidden");
  c.set("membership", { organizationId, role });
  await next();
});

/** Tells if a role manages its organization. Better Auth separates several roles with commas. */
export function isManager(role: string): boolean {
  return role.split(",").some((name) => name === "owner" || name === "admin");
}

/** Tells if a role owns its organization: only an owner can delete it. */
export function isOwner(role: string): boolean {
  return role.split(",").includes("owner");
}

/** Requires an owner or an admin of the organization. Runs after `requireMember`. */
export const requireManager = createMiddleware<AppEnv>(async (c, next) => {
  if (!isManager(c.var.membership.role)) throw new ApiError(403, "auth.forbidden");
  await next();
});

/** Refuses a sensitive action while an admin is signed in as a customer. */
export const denyImpersonation = createMiddleware<AppEnv>(async (c, next) => {
  if (c.var.session.impersonatedBy) throw new ApiError(403, "impersonation.forbidden");
  await next();
});
