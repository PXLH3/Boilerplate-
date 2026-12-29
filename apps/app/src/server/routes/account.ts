import { createRoute, z } from "@hono/zod-openapi";
import { planIds } from "@repo/config/plans";
import { locales } from "@repo/config/site";
import {
  account,
  billingProfile,
  emailLog,
  file,
  freeAccess,
  freeClaim,
  invitation,
  member,
  newsletterSubscriber,
  organization,
  salesOrder,
  session,
  subscription,
  ticket,
  ticketMessage,
  user,
  withdrawal,
} from "@repo/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getActivePlan } from "../lib/access.ts";
import { isAdmin } from "../lib/admin.ts";
import { auditEntry } from "../lib/audit.ts";
import { getUserLocale } from "../lib/auth.ts";
import { confirmIdentity, emptyOrganizations } from "../lib/deletion.ts";
import { ApiError } from "../lib/errors.ts";
import { createRouter, errorResponses, json, jsonBody, okSchema } from "../lib/router.ts";
import { exportSaasData } from "../lib/saas-data.ts";
import { denyImpersonation, isOwner, requireMember, requireSession } from "../middleware/auth.ts";

const accountSchema = z
  .object({
    user: z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      locale: z.enum(locales),
      isAdmin: z.boolean(),
    }),
    organization: z.object({ id: z.string(), name: z.string(), role: z.string() }),
    plan: z.enum(planIds),
    impersonated: z.boolean(),
  })
  .openapi("Account");

/** Account of the signed-in user, and its GDPR rights: export and deletion. */
export const accountRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "Get the signed-in user, the active organization and its plan",
      middleware: [requireSession, requireMember] as const,
      responses: { 200: json(accountSchema, "The current account"), ...errorResponses },
    }),
    async (c) => {
      const { db, membership, session: current } = c.var;
      const [[active], plan] = await Promise.all([
        db
          .select({ name: organization.name })
          .from(organization)
          .where(eq(organization.id, membership.organizationId)),
        getActivePlan(db, membership.organizationId),
      ]);
      const { id, name, email } = c.var.user;
      return c.json(
        {
          user: {
            id,
            name,
            email,
            locale: getUserLocale(c.var.user),
            isAdmin: isAdmin(c.env, c.var.user),
          },
          organization: {
            id: membership.organizationId,
            name: active?.name ?? "",
            role: membership.role,
          },
          plan,
          impersonated: Boolean(current.impersonatedBy),
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/export",
      summary: "Download the personal data of the signed-in user",
      middleware: [requireSession, denyImpersonation] as const,
      responses: {
        200: json(z.record(z.string(), z.array(z.unknown())), "All data, one list per type"),
        ...errorResponses,
      },
    }),
    async (c) => {
      const { db } = c.var;
      const userId = c.var.user.id;
      const memberships = await db
        .select({ organizationId: member.organizationId, role: member.role })
        .from(member)
        .where(eq(member.userId, userId));
      // Billing data belongs to an organization: only its owner can export it.
      const ownedIds = memberships
        .filter(({ role }) => isOwner(role))
        .map(({ organizationId }) => organizationId);

      // Tokens and password hashes are secrets, not personal data: they are never selected.
      const [
        users,
        accounts,
        sessions,
        organizations,
        subscriptions,
        offers,
        files,
        tickets,
        messages,
        emails,
        billingProfiles,
        orders,
        newsletter,
        withdrawals,
        freeClaims,
      ] = await db.batch([
        db
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            emailVerified: user.emailVerified,
            image: user.image,
            locale: user.locale,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
          })
          .from(user)
          .where(eq(user.id, userId)),
        db
          .select({ provider: account.providerId, createdAt: account.createdAt })
          .from(account)
          .where(eq(account.userId, userId)),
        db
          .select({
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
            createdAt: session.createdAt,
            expiresAt: session.expiresAt,
          })
          .from(session)
          .where(eq(session.userId, userId)),
        db
          .select({
            id: organization.id,
            name: organization.name,
            role: member.role,
            joinedAt: member.createdAt,
          })
          .from(member)
          .innerJoin(organization, eq(organization.id, member.organizationId))
          .where(eq(member.userId, userId)),
        db.select().from(subscription).where(inArray(subscription.organizationId, ownedIds)),
        db
          .select({ planId: freeAccess.planId, endsAt: freeAccess.endsAt })
          .from(freeAccess)
          .where(inArray(freeAccess.organizationId, ownedIds)),
        db.select().from(file).where(eq(file.uploadedBy, userId)),
        db.select().from(ticket).where(eq(ticket.createdBy, userId)),
        db
          .select()
          .from(ticketMessage)
          .where(and(eq(ticketMessage.authorId, userId), eq(ticketMessage.fromSupport, false))),
        db.select().from(emailLog).where(eq(emailLog.recipient, c.var.user.email.toLowerCase())),
        db.select().from(billingProfile).where(inArray(billingProfile.organizationId, ownedIds)),
        db.select().from(salesOrder).where(inArray(salesOrder.organizationId, ownedIds)),
        db
          .select({ email: newsletterSubscriber.email, createdAt: newsletterSubscriber.createdAt })
          .from(newsletterSubscriber)
          .where(eq(newsletterSubscriber.email, c.var.user.email.toLowerCase())),
        db.select().from(withdrawal).where(inArray(withdrawal.organizationId, ownedIds)),
        // Its keys are secrets: they only serve to recognize a second account.
        db
          .select({ month: freeClaim.month, createdAt: freeClaim.createdAt })
          .from(freeClaim)
          .where(inArray(freeClaim.organizationId, ownedIds)),
      ]);
      const saasData = await exportSaasData(db, userId, ownedIds);
      c.header("content-disposition", 'attachment; filename="account-export.json"');
      return c.json(
        {
          users,
          accounts,
          sessions,
          organizations,
          subscriptions,
          freeAccess: offers,
          files,
          tickets,
          messages,
          emails,
          billingProfiles,
          orders,
          newsletter,
          withdrawals,
          freeClaims,
          ...saasData,
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/",
      summary: "Delete the account, its organizations, files and subscriptions",
      middleware: [requireSession, denyImpersonation] as const,
      // Empty for an account without password, which must then have just signed in.
      request: { body: jsonBody(z.object({ password: z.string() })) },
      responses: { 200: json(okSchema, "The account is deleted"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { id: userId, email } = c.var.user;
      await confirmIdentity(c.var, c.req.raw.headers, c.req.valid("json").password);
      const ownedIds = await findOrganizationsToDelete(db, userId);
      await emptyOrganizations(c.env, db, ownedIds);

      // The tables that depend on an organization or a user are deleted by their foreign keys,
      // the ones of `packages/db/saas` included.
      await db.batch([
        db.delete(organization).where(inArray(organization.id, ownedIds)),
        db.delete(invitation).where(eq(invitation.email, email)),
        db.delete(user).where(eq(user.id, userId)),
        db.delete(emailLog).where(eq(emailLog.recipient, email.toLowerCase())),
        db.delete(newsletterSubscriber).where(eq(newsletterSubscriber.email, email.toLowerCase())),
      ]);
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/stop-impersonating",
      summary: "Leave the account of a customer and go back to the admin session",
      middleware: [requireSession] as const,
      responses: { 200: json(okSchema, "The admin session is back"), ...errorResponses },
    }),
    async (c) => {
      const { impersonatedBy } = c.var.session;
      if (!impersonatedBy) throw new ApiError(403, "auth.forbidden");
      await auditEntry(c.var.db, {
        actorId: impersonatedBy,
        action: "user.stop_impersonating",
        targetType: "user",
        targetId: c.var.user.id,
      });
      const { headers } = await c.var.auth.api.stopImpersonating({
        headers: c.req.raw.headers,
        returnHeaders: true,
      });
      for (const cookie of headers.getSetCookie()) {
        c.header("set-cookie", cookie, { append: true });
      }
      return c.json({ ok: true as const }, 200);
    },
  );

/**
 * Lists the organizations that disappear with a user: the ones where nobody else is a member.
 * Refuses with `account.owns_team` when the user is the only owner of a team with other members.
 */
async function findOrganizationsToDelete(
  db: Parameters<typeof getActivePlan>[0],
  userId: string,
): Promise<string[]> {
  const own = db
    .select({ id: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId));
  const members = await db
    .select({
      organizationId: member.organizationId,
      userId: member.userId,
      role: member.role,
    })
    .from(member)
    .where(inArray(member.organizationId, own));

  const toDelete: string[] = [];
  for (const [organizationId, all] of Object.entries(
    Object.groupBy(members, (row) => row.organizationId),
  )) {
    const others = (all ?? []).filter((row) => row.userId !== userId);
    if (others.length === 0) toDelete.push(organizationId);
    else if (!others.some(({ role }) => isOwner(role)))
      throw new ApiError(409, "account.owns_team");
  }
  return toDelete;
}
