import { createRoute, z } from "@hono/zod-openapi";
import { billingCustomer, failedPayment, kpiDaily, organization } from "@repo/db/schema";
import { desc, eq, isNull } from "drizzle-orm";
import { computeKpis } from "../../lib/metrics.ts";
import { createRouter, dateSchema, errorResponses, json } from "../../lib/router.ts";

const rateSchema = z.number().nullable();

const kpisSchema = z
  .object({
    last30Days: z.object({
      mrr: z.number().int(),
      subscribers: z.number().int(),
      canceled: z.number().int(),
      churnRate: rateSchema,
      signups: z.number().int(),
      activated: z.number().int(),
      activationRate: rateSchema,
    }),
    history: z.array(
      z.object({
        date: z.string(),
        mrr: z.number().int(),
        subscribers: z.number().int(),
        canceled: z.number().int(),
        signups: z.number().int(),
        activated: z.number().int(),
      }),
    ),
    failedPayments: z.array(
      z.object({
        id: z.string(),
        organizationName: z.string(),
        amount: z.number().int(),
        currency: z.string(),
        failedAt: dateSchema,
        stripeCustomerId: z.string().nullable(),
      }),
    ),
  })
  .openapi("Kpis");

/** Overview of the business. The formulas are in `lib/metrics.ts`. */
export const adminKpiRoutes = createRouter().openapi(
  createRoute({
    method: "get",
    path: "/",
    summary: "Get the KPIs, their daily history and the payments that failed",
    responses: { 200: json(kpisSchema, "KPIs and failed payments"), ...errorResponses },
  }),
  async (c) => {
    const { db } = c.var;
    const [last30Days, history, payments] = await Promise.all([
      computeKpis(db),
      db.select().from(kpiDaily).orderBy(desc(kpiDaily.date)).limit(30),
      db
        .select({
          id: failedPayment.id,
          organizationName: organization.name,
          amount: failedPayment.amount,
          currency: failedPayment.currency,
          failedAt: failedPayment.failedAt,
          stripeCustomerId: billingCustomer.stripeCustomerId,
        })
        .from(failedPayment)
        .innerJoin(organization, eq(organization.id, failedPayment.organizationId))
        .leftJoin(billingCustomer, eq(billingCustomer.organizationId, failedPayment.organizationId))
        .where(isNull(failedPayment.resolvedAt))
        .orderBy(desc(failedPayment.failedAt))
        .limit(50),
    ]);
    return c.json(
      {
        last30Days,
        history: history.map(({ createdAt: _, ...day }) => day),
        failedPayments: payments.map((payment) => ({
          ...payment,
          failedAt: payment.failedAt.toISOString(),
        })),
      },
      200,
    );
  },
);
