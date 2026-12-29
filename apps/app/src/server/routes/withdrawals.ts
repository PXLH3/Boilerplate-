import { createRoute, z } from "@hono/zod-openapi";
import { salesOrder, withdrawal } from "@repo/db/schema";
import { and, desc, eq, ne } from "drizzle-orm";
import { getUserLocale } from "../lib/auth.ts";
import {
  createRouter,
  dateSchema,
  errorResponses,
  json,
  jsonBody,
  okSchema,
} from "../lib/router.ts";
import {
  getRefundLimit,
  isWithdrawnSale,
  listContracts,
  requestWithdrawal,
} from "../lib/withdrawals.ts";
import {
  denyImpersonation,
  requireManager,
  requireMember,
  requireSession,
} from "../middleware/auth.ts";

const withdrawalsSchema = z
  .object({
    /** Purchases that can still be withdrawn. Always empty for a company. */
    contracts: z.array(
      z.object({
        id: z.string(),
        item: z.string(),
        amount: z.number().nullable(),
        currency: z.string(),
        concludedAt: dateSchema,
        until: dateSchema.nullable(),
      }),
    ),
    requests: z.array(
      z.object({
        id: z.string(),
        item: z.string(),
        createdAt: dateSchema,
        /** Legal limit of a refund still due, `null` once it is made. */
        refundBy: dateSchema.nullable(),
      }),
    ),
  })
  .openapi("Withdrawals");

/** Right of a consumer to withdraw from a purchase during 14 days. */
export const withdrawalRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the purchases that can be withdrawn, and the withdrawals already asked",
      middleware: [requireSession, requireMember, requireManager] as const,
      responses: { 200: json(withdrawalsSchema, "Newest first"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { organizationId } = c.var.membership;
      const isOwn = eq(withdrawal.organizationId, organizationId);
      const [contracts, requests, due] = await Promise.all([
        listContracts(db, organizationId),
        db.select().from(withdrawal).where(isOwn).orderBy(desc(withdrawal.createdAt)),
        db
          .selectDistinct({ id: withdrawal.id })
          .from(withdrawal)
          .innerJoin(salesOrder, isWithdrawnSale)
          .where(and(isOwn, ne(salesOrder.status, "refunded"))),
      ]);
      const dueIds = new Set(due.map(({ id }) => id));
      return c.json(
        {
          contracts: contracts
            .sort((a, b) => b.concludedAt.getTime() - a.concludedAt.getTime())
            .map((contract) => ({
              ...contract,
              concludedAt: contract.concludedAt.toISOString(),
              until: contract.until?.toISOString() ?? null,
            })),
          requests: requests.map(({ id, item, createdAt }) => ({
            id,
            item,
            createdAt: createdAt.toISOString(),
            refundBy: dueIds.has(id) ? getRefundLimit(createdAt).toISOString() : null,
          })),
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      summary: "Withdraw from a purchase: ends it now, emails a receipt and asks for the refund",
      middleware: [requireSession, denyImpersonation, requireMember, requireManager] as const,
      request: {
        body: jsonBody(
          z.object({ contractId: z.string(), name: z.string().trim().min(1).max(200) }),
        ),
      },
      responses: { 201: json(okSchema, "The withdrawal is recorded"), ...errorResponses },
    }),
    async (c) => {
      const { user } = c.var;
      await requestWithdrawal(c.env, c.var.db, {
        ...c.req.valid("json"),
        organizationId: c.var.membership.organizationId,
        email: user.email,
        locale: getUserLocale(user),
      });
      return c.json({ ok: true as const }, 201);
    },
  );
