import { createRoute, z } from "@hono/zod-openapi";
import { disputeStatuses, orderStatuses, salesOrder, withdrawal } from "@repo/db/schema";
import { desc, eq, sql } from "drizzle-orm";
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
import { createStripe } from "../../lib/stripe.ts";
import { getRefundLimit, isWithdrawnSale } from "../../lib/withdrawals.ts";

const orderSchema = z
  .object({
    id: z.string(),
    item: z.string(),
    buyerName: z.string(),
    buyerEmail: z.string(),
    amount: z.number(),
    currency: z.string(),
    status: z.enum(orderStatuses),
    disputeStatus: z.enum(disputeStatuses).nullable(),
    disputeDueAt: dateSchema.nullable(),
    /** Legal limit to refund a consumer who withdrew, `null` when no refund is due. */
    refundBy: dateSchema.nullable(),
    invoiceUrl: z.string().nullable(),
    shippingAddress: z.string().nullable(),
    shippedAt: dateSchema.nullable(),
    trackingNumber: z.string().nullable(),
    createdAt: dateSchema,
  })
  .openapi("AdminOrder");

const params = z.object({ id: z.string() });

/** All sales: refund one, or mark a physical one as shipped. */
export const adminOrderRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the latest sales",
      responses: {
        200: json(z.array(orderSchema), "The refunds due first, then the newest"),
        ...errorResponses,
      },
    }),
    async (c) => {
      const isDue = sql`${withdrawal.id} is not null and ${salesOrder.status} <> 'refunded'`;
      const rows = await c.var.db
        .select({ order: salesOrder, withdrawnAt: withdrawal.createdAt })
        .from(salesOrder)
        .leftJoin(withdrawal, isWithdrawnSale)
        .orderBy(desc(isDue), desc(salesOrder.createdAt))
        .limit(100);
      return c.json(
        rows.map(({ order: row, withdrawnAt }) =>
          orderSchema.parse({
            ...row,
            refundBy:
              withdrawnAt && row.status !== "refunded"
                ? getRefundLimit(withdrawnAt).toISOString()
                : null,
            disputeDueAt: row.disputeDueAt?.toISOString() ?? null,
            shippedAt: row.shippedAt?.toISOString() ?? null,
            createdAt: row.createdAt.toISOString(),
          }),
        ),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/refund",
      summary: "Refund a sale in full",
      request: { params },
      responses: { 200: json(okSchema, "Refunded"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { id } = c.req.valid("param");
      const [order] = await db.select().from(salesOrder).where(eq(salesOrder.id, id));
      if (!order?.paymentIntentId || order.status === "refunded") {
        throw new ApiError(404, "not_found");
      }
      // The bank already took the money back, or holds it: a refund would pay the buyer twice.
      if (order.disputeStatus === "open" || order.disputeStatus === "lost") {
        throw new ApiError(409, "order.disputed");
      }
      // Written before the call: no refund can happen without a trace.
      await auditEntry(db, {
        actorId: c.var.user.id,
        action: "order.refund",
        targetType: "order",
        targetId: id,
      });
      await createStripe(c.env).refunds.create(
        { payment_intent: order.paymentIntentId },
        // Two clicks must not refund twice.
        { idempotencyKey: `refund-${id}` },
      );
      await db
        .update(salesOrder)
        .set({ status: "refunded", refunded: order.amount })
        .where(eq(salesOrder.id, id));
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/ship",
      summary: "Mark a physical sale as shipped",
      request: {
        params,
        body: jsonBody(z.object({ trackingNumber: z.string().trim().min(1).max(100) })),
      },
      responses: { 200: json(okSchema, "Shipped"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { id } = c.req.valid("param");
      const [order] = await db.select().from(salesOrder).where(eq(salesOrder.id, id));
      if (!order?.shippingAddress) throw new ApiError(404, "not_found");
      await db.batch([
        db
          .update(salesOrder)
          .set({ shippedAt: new Date(), trackingNumber: c.req.valid("json").trackingNumber })
          .where(eq(salesOrder.id, id)),
        auditEntry(db, {
          actorId: c.var.user.id,
          action: "order.ship",
          targetType: "order",
          targetId: id,
        }),
      ]);
      return c.json({ ok: true as const }, 200);
    },
  );
