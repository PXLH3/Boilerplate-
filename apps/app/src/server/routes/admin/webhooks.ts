import { createRoute, z } from "@hono/zod-openapi";
import { stripeEvent, stripeEventStatuses } from "@repo/db/schema";
import { desc, eq, inArray } from "drizzle-orm";
import { auditEntry } from "../../lib/audit.ts";
import { ApiError } from "../../lib/errors.ts";
import { createRouter, dateSchema, errorResponses, json, okSchema } from "../../lib/router.ts";
import { createStripe, handleStripeEvent } from "../../lib/stripe.ts";

const eventSchema = z
  .object({
    id: z.string(),
    type: z.string(),
    status: z.enum(stripeEventStatuses),
    error: z.string().nullable(),
    updatedAt: dateSchema,
  })
  .openapi("StripeEvent");

/** Stripe events that did not succeed, and a way to run them again. */
export const adminWebhookRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the Stripe events that failed or never finished",
      responses: { 200: json(z.array(eventSchema), "Up to 50 events"), ...errorResponses },
    }),
    async (c) => {
      const rows = await c.var.db
        .select()
        .from(stripeEvent)
        .where(inArray(stripeEvent.status, ["failed", "processing"]))
        .orderBy(desc(stripeEvent.updatedAt))
        .limit(50);
      return c.json(
        rows.map(({ id, type, status, error, updatedAt }) => ({
          id,
          type,
          status,
          error,
          updatedAt: updatedAt.toISOString(),
        })),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/retry",
      summary: "Read an event again from Stripe and process it. Stripe keeps events for 30 days",
      request: { params: z.object({ id: z.string() }) },
      responses: { 200: json(okSchema, "The event is processed"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { id } = c.req.valid("param");
      const [known] = await db.select().from(stripeEvent).where(eq(stripeEvent.id, id));
      if (!known) throw new ApiError(404, "not_found");
      const stripe = createStripe(c.env);
      await auditEntry(db, {
        actorId: c.var.user.id,
        action: "webhook.retry",
        targetType: "webhook",
        targetId: id,
      });
      await handleStripeEvent(db, stripe, await stripe.events.retrieve(id));
      return c.json({ ok: true as const }, 200);
    },
  );
