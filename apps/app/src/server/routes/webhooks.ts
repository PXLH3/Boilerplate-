import { createRoute } from "@hono/zod-openapi";
import Stripe from "stripe";
import { ApiError } from "../lib/errors.ts";
import { createRouter, errorResponses, json, okSchema } from "../lib/router.ts";
import { createStripe, handleStripeEvent } from "../lib/stripe.ts";

/** Calls from other services. Each one proves its origin with a signature. */
export const webhookRoutes = createRouter().openapi(
  createRoute({
    method: "post",
    path: "/stripe",
    summary: "Receive an event from Stripe",
    responses: { 200: json(okSchema, "Processed now or before"), ...errorResponses },
  }),
  async (c) => {
    const stripe = createStripe(c.env);
    const signature = c.req.header("stripe-signature");
    if (!c.env.STRIPE_WEBHOOK_SECRET) throw new ApiError(503, "billing.not_configured");
    if (!signature) throw new ApiError(400, "webhook.invalid_signature");

    let event: Stripe.Event;
    try {
      event = await stripe.webhooks.constructEventAsync(
        await c.req.text(),
        signature,
        c.env.STRIPE_WEBHOOK_SECRET,
        undefined,
        Stripe.createSubtleCryptoProvider(),
      );
    } catch (error) {
      console.error("Stripe webhook refused", error);
      throw new ApiError(400, "webhook.invalid_signature");
    }
    await handleStripeEvent(c.var.db, stripe, event);
    return c.json({ ok: true as const }, 200);
  },
);
