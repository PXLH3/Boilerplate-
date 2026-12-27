import { createRoute, z } from "@hono/zod-openapi";
import { paidPlanIds, planIds } from "@repo/config/plans";
import type { Database } from "@repo/db";
import {
  billingCustomer,
  freeAccess,
  member,
  organization,
  session,
  subscription,
  user,
} from "@repo/db/schema";
import { and, desc, eq, gt, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { activeStatuses, getActivePlan } from "../../lib/access.ts";
import { auditEntry } from "../../lib/audit.ts";
import { ApiError } from "../../lib/errors.ts";
import {
  createRouter,
  dateSchema,
  errorResponses,
  json,
  jsonBody,
  okSchema,
} from "../../lib/router.ts";

const pageSize = 50;

const customerSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    banned: z.boolean(),
    isAdmin: z.boolean(),
    createdAt: dateSchema,
  })
  .openapi("Customer");

const customerDetailSchema = customerSchema
  .extend({
    organizations: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        role: z.string(),
        plan: z.enum(planIds),
        hasSubscription: z.boolean(),
        stripeCustomerId: z.string().nullable(),
        freeAccess: z.array(
          z.object({
            id: z.string(),
            planId: z.enum(paidPlanIds),
            reason: z.string(),
            endsAt: dateSchema,
          }),
        ),
      }),
    ),
    /** Open sessions, without their tokens. */
    sessions: z.array(
      z.object({ id: z.string(), userAgent: z.string().nullable(), createdAt: dateSchema }),
    ),
  })
  .openapi("CustomerDetail");

const userParam = z.object({ userId: z.string() });
const done = json(okSchema, "Done, and written to the audit log");

/** Customers of the SaaS: search, details and support actions. */
export const adminCustomerRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the customers, or search one by the start of the email or by id",
      request: {
        query: z.object({
          search: z.string().trim().toLowerCase().max(200).optional(),
          before: dateSchema.optional(),
        }),
      },
      responses: {
        200: json(z.array(customerSchema), `Up to ${pageSize} customers, newest first`),
        ...errorResponses,
      },
    }),
    async (c) => {
      const { search, before } = c.req.valid("query");
      const rows = await c.var.db
        .select()
        .from(user)
        .where(
          and(
            // A range uses the index of the email, unlike a LIKE that starts with a wildcard.
            search
              ? or(
                  and(gte(user.email, search), lt(user.email, `${search}\uffff`)),
                  eq(user.id, search),
                )
              : undefined,
            before ? lt(user.createdAt, new Date(before)) : undefined,
          ),
        )
        .orderBy(desc(user.createdAt))
        .limit(pageSize);
      return c.json(rows.map(toCustomer), 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{userId}",
      summary: "Get a customer with the organizations, plans and open sessions",
      request: { params: userParam },
      responses: { 200: json(customerDetailSchema, "The customer"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const customer = await findUser(db, c.req.valid("param").userId);
      const [organizations, sessions] = await Promise.all([
        getOrganizations(db, customer.id),
        db
          .select({
            id: session.id,
            userAgent: session.userAgent,
            createdAt: session.createdAt,
          })
          .from(session)
          .where(and(eq(session.userId, customer.id), gt(session.expiresAt, new Date())))
          .orderBy(desc(session.createdAt)),
      ]);
      return c.json(
        {
          ...toCustomer(customer),
          organizations,
          sessions: sessions.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{userId}/ban",
      summary: "Block an account and close its sessions",
      request: { params: userParam },
      responses: { 200: done, ...errorResponses },
    }),
    async (c) => {
      const customer = await findManageableUser(c.var.db, c.req.valid("param").userId);
      await auditEntry(c.var.db, {
        actorId: c.var.user.id,
        action: "user.ban",
        targetType: "user",
        targetId: customer.id,
      });
      await c.var.auth.api.banUser({
        body: { userId: customer.id },
        headers: c.req.raw.headers,
      });
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{userId}/unban",
      summary: "Unblock an account",
      request: { params: userParam },
      responses: { 200: done, ...errorResponses },
    }),
    async (c) => {
      const customer = await findUser(c.var.db, c.req.valid("param").userId);
      await auditEntry(c.var.db, {
        actorId: c.var.user.id,
        action: "user.unban",
        targetType: "user",
        targetId: customer.id,
      });
      await c.var.auth.api.unbanUser({
        body: { userId: customer.id },
        headers: c.req.raw.headers,
      });
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{userId}/revoke-sessions",
      summary: "Sign a customer out everywhere",
      request: { params: userParam },
      responses: { 200: done, ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const customer = await findUser(db, c.req.valid("param").userId);
      await db.batch([
        db.delete(session).where(eq(session.userId, customer.id)),
        auditEntry(db, {
          actorId: c.var.user.id,
          action: "user.revoke_sessions",
          targetType: "user",
          targetId: customer.id,
        }),
      ]);
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{userId}/impersonate",
      summary: "Sign in as a customer for one hour at most",
      request: { params: userParam },
      responses: { 200: done, ...errorResponses },
    }),
    async (c) => {
      const customer = await findManageableUser(c.var.db, c.req.valid("param").userId);
      await auditEntry(c.var.db, {
        actorId: c.var.user.id,
        action: "user.impersonate",
        targetType: "user",
        targetId: customer.id,
      });
      const { headers } = await c.var.auth.api.impersonateUser({
        body: { userId: customer.id },
        headers: c.req.raw.headers,
        returnHeaders: true,
      });
      for (const cookie of headers.getSetCookie()) {
        c.header("set-cookie", cookie, { append: true });
      }
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{userId}/free-access",
      summary: "Offer a paid plan to an organization of the customer until a date",
      request: {
        params: userParam,
        body: jsonBody(
          z.object({
            organizationId: z.string(),
            planId: z.enum(paidPlanIds),
            reason: z.string().trim().min(1).max(500),
            endsAt: dateSchema,
          }),
        ),
      },
      responses: { 201: done, ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { userId } = c.req.valid("param");
      const { organizationId, planId, reason, endsAt } = c.req.valid("json");
      if (new Date(endsAt) <= new Date()) throw new ApiError(400, "request.invalid");
      const [membership] = await db
        .select({ id: member.id })
        .from(member)
        .where(and(eq(member.userId, userId), eq(member.organizationId, organizationId)));
      if (!membership) throw new ApiError(404, "not_found");
      await db.batch([
        db.insert(freeAccess).values({
          organizationId,
          planId,
          reason,
          endsAt: new Date(endsAt),
          grantedBy: c.var.user.id,
        }),
        auditEntry(db, {
          actorId: c.var.user.id,
          action: "free_access.grant",
          targetType: "organization",
          targetId: organizationId,
          details: { planId, endsAt },
        }),
      ]);
      return c.json({ ok: true as const }, 201);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{userId}/free-access/{id}",
      summary: "End a free access now",
      request: { params: userParam.extend({ id: z.string() }) },
      responses: { 200: done, ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { userId, id } = c.req.valid("param");
      const [offer] = await db
        .select({ organizationId: freeAccess.organizationId })
        .from(freeAccess)
        .innerJoin(member, eq(member.organizationId, freeAccess.organizationId))
        .where(and(eq(freeAccess.id, id), eq(member.userId, userId), isNull(freeAccess.revokedAt)));
      if (!offer) throw new ApiError(404, "not_found");
      await db.batch([
        db.update(freeAccess).set({ revokedAt: new Date() }).where(eq(freeAccess.id, id)),
        auditEntry(db, {
          actorId: c.var.user.id,
          action: "free_access.revoke",
          targetType: "organization",
          targetId: offer.organizationId,
        }),
      ]);
      return c.json({ ok: true as const }, 200);
    },
  );

type UserRow = typeof user.$inferSelect;

/** Turns a user row into what the panel shows. */
function toCustomer(row: UserRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: row.emailVerified,
    banned: row.banned === true,
    isAdmin: row.role === "admin",
    createdAt: row.createdAt.toISOString(),
  };
}

/** Finds any user, or throws `not_found`. */
async function findUser(db: Database, id: string): Promise<UserRow> {
  const [row] = await db.select().from(user).where(eq(user.id, id));
  if (!row) throw new ApiError(404, "not_found");
  return row;
}

/** Finds a user that an admin may block or impersonate: never another admin, nor oneself. */
async function findManageableUser(db: Database, id: string): Promise<UserRow> {
  const row = await findUser(db, id);
  if (row.role === "admin") throw new ApiError(403, "auth.forbidden");
  return row;
}

/** Lists the organizations of a user with their plan and their running free access. */
async function getOrganizations(db: Database, userId: string) {
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      role: member.role,
      stripeCustomerId: billingCustomer.stripeCustomerId,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .leftJoin(billingCustomer, eq(billingCustomer.organizationId, organization.id))
    .where(eq(member.userId, userId));

  return Promise.all(
    rows.map(async (row) => {
      const [plan, active, offers] = await Promise.all([
        getActivePlan(db, row.id),
        db
          .select({ id: subscription.id })
          .from(subscription)
          .where(
            and(
              eq(subscription.organizationId, row.id),
              inArray(subscription.status, activeStatuses),
            ),
          )
          .limit(1),
        db
          .select({
            id: freeAccess.id,
            planId: freeAccess.planId,
            reason: freeAccess.reason,
            endsAt: freeAccess.endsAt,
          })
          .from(freeAccess)
          .where(
            and(
              eq(freeAccess.organizationId, row.id),
              isNull(freeAccess.revokedAt),
              gt(freeAccess.endsAt, new Date()),
            ),
          ),
      ]);
      return {
        ...row,
        plan,
        hasSubscription: active.length > 0,
        freeAccess: offers.map((offer) => ({ ...offer, endsAt: offer.endsAt.toISOString() })),
      };
    }),
  );
}
