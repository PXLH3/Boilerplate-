import { env } from "cloudflare:workers";
import { getLookupKey } from "@repo/config/plans";
import { site } from "@repo/config/site";
import { billingCustomer } from "@repo/db/schema";
import Stripe from "stripe";
import { vi } from "vitest";
import { Browser, db, paidPlan } from "./helpers.ts";

const stripe = new Stripe("stripe-test-key");

/** What the fake Stripe API answers for each address, such as `/v1/subscriptions/sub_1`. */
export type StripeAnswers = Record<string, unknown>;

/** Replaces the network with fake Stripe answers, and returns the calls received. */
export function mockStripe(
  answers: StripeAnswers,
): { method: string; path: string; body: string }[] {
  const calls: { method: string; path: string; body: string }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input as RequestInfo, init as RequestInit);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path, body: await request.text() });
    const answer = answers[path];
    return answer === undefined
      ? Response.json(
          { error: { type: "invalid_request_error", code: "resource_missing" } },
          { status: 404 },
        )
      : Response.json(answer);
  });
  return calls;
}

/** Links an organization to a new fake customer and returns its id. */
export async function createCustomer(organizationId: string): Promise<string> {
  const stripeCustomerId = `cus_${crypto.randomUUID()}`;
  await db.insert(billingCustomer).values({ organizationId, stripeCustomerId });
  return stripeCustomerId;
}

/** Builds a subscription as Stripe returns it. */
export function fakeSubscription(id: string, customer: string, overrides: object = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    id,
    object: "subscription",
    customer,
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    start_date: now,
    ended_at: null,
    items: {
      data: [
        {
          quantity: 1,
          current_period_end: now + 30 * 24 * 60 * 60,
          price: {
            unit_amount: 1900,
            currency: site.currency,
            lookup_key: getLookupKey(paidPlan, "month"),
            recurring: { interval: "month" },
          },
        },
      ],
    },
    ...overrides,
  };
}

/** Sends a signed event to the webhook, like Stripe does. */
export async function sendEvent(
  id: string,
  type: string,
  object: object,
  secret?: string,
): Promise<Response> {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  const signature = await stripe.webhooks.generateTestHeaderStringAsync({
    payload,
    secret: secret ?? env.STRIPE_WEBHOOK_SECRET,
    cryptoProvider: Stripe.createSubtleCryptoProvider(),
  });
  return new Browser().send("POST", "/api/webhooks/stripe", {
    body: JSON.parse(payload),
    headers: { "stripe-signature": signature },
  });
}
