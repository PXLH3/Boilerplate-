import { features } from "@repo/config/features";
import { failedPayment, freeAccess, salesOrder, stripeEvent, subscription } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getActivePlan } from "../src/server/lib/access.ts";
import { createUser, db, join, paidPlan, readEmails, readError } from "./helpers.ts";
import { createCustomer, fakeSubscription, mockStripe, sendEvent } from "./stripe.ts";

afterEach(() => vi.restoreAllMocks());

const uniqueId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

describe("Stripe webhook", () => {
  it("refuses a wrong signature", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await sendEvent("evt_x", "invoice.paid", {}, "another-secret");
    expect(await readError(response)).toEqual({ status: 400, code: "webhook.invalid_signature" });
  });

  it("gives the plan, and changes nothing when the event comes twice", async () => {
    const { organizationId } = await createUser();
    const customer = await createCustomer(organizationId);
    const id = uniqueId("sub");
    const calls = mockStripe({ [`/v1/subscriptions/${id}`]: fakeSubscription(id, customer) });
    const eventId = uniqueId("evt");

    expect((await sendEvent(eventId, "customer.subscription.created", { id })).status).toBe(200);
    expect(await getActivePlan(db, organizationId)).toBe(paidPlan);
    expect((await sendEvent(eventId, "customer.subscription.created", { id })).status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(await db.select().from(subscription).where(eq(subscription.id, id))).toHaveLength(1);
  });

  it("records a paid subscription invoice once, as a sale of its plan", async () => {
    const { organizationId } = await createUser();
    const customer = await createCustomer(organizationId);
    const [id, subscriptionId] = [`in_${crypto.randomUUID()}`, `sub_${crypto.randomUUID()}`];
    const parent = { subscription_details: { subscription: subscriptionId } };
    mockStripe({
      [`/v1/invoices/${id}`]: {
        id,
        customer,
        status: "paid",
        amount_paid: 1900,
        currency: "eur",
        parent,
      },
      [`/v1/subscriptions/${subscriptionId}`]: fakeSubscription(subscriptionId, customer),
      "/v1/invoice_payments": { data: [{ payment: { payment_intent: "pi_1" } }] },
    });
    for (const event of ["evt_a", "evt_b"]) {
      expect((await sendEvent(`${event}_${id}`, "invoice.paid", { id })).status).toBe(200);
    }
    const sales = await db.select().from(salesOrder).where(eq(salesOrder.stripeId, id));
    expect(sales).toMatchObject([{ kind: "subscription", item: paidPlan, amount: 1900 }]);
  });

  it("follows the current state in Stripe, whatever the order of the events", async () => {
    const { organizationId } = await createUser();
    const customer = await createCustomer(organizationId);
    const id = uniqueId("sub");
    const ended = fakeSubscription(id, customer, { status: "canceled", ended_at: 1_800_000_000 });
    mockStripe({ [`/v1/subscriptions/${id}`]: ended });
    await sendEvent(uniqueId("evt"), "customer.subscription.deleted", { id });
    await sendEvent(uniqueId("evt"), "customer.subscription.created", { id });
    expect(await getActivePlan(db, organizationId)).toBe("free");
  });

  it("keeps the error of a failed event and lets it run again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { organizationId } = await createUser();
    const customer = await createCustomer(organizationId);
    const id = uniqueId("sub");
    const eventId = uniqueId("evt");
    mockStripe({});
    const failed = await sendEvent(eventId, "customer.subscription.created", { id });
    expect(await readError(failed)).toEqual({ status: 500, code: "webhook.processing_failed" });
    const [row] = await db.select().from(stripeEvent).where(eq(stripeEvent.id, eventId));
    expect(row).toMatchObject({ status: "failed" });
    expect(row?.error).toBeTruthy();

    mockStripe({ [`/v1/subscriptions/${id}`]: fakeSubscription(id, customer) });
    expect((await sendEvent(eventId, "customer.subscription.created", { id })).status).toBe(200);
    expect(await getActivePlan(db, organizationId)).toBe(paidPlan);
  });

  it("refuses an event that is already running, then accepts it after a crash", async () => {
    const eventId = uniqueId("evt");
    const start = (updatedAt: Date) =>
      db
        .insert(stripeEvent)
        .values({ id: eventId, type: "invoice.paid", status: "processing", updatedAt })
        .onConflictDoUpdate({ target: stripeEvent.id, set: { updatedAt } });
    mockStripe({});
    await start(new Date());
    expect((await sendEvent(eventId, "charge.refunded", {})).status).toBe(409);
    await start(new Date(Date.now() - 6 * 60 * 1000));
    expect((await sendEvent(eventId, "charge.refunded", {})).status).toBe(200);
  });

  it("ignores a customer of another product of the same Stripe account", async () => {
    const id = uniqueId("sub");
    mockStripe({ [`/v1/subscriptions/${id}`]: fakeSubscription(id, "cus_unknown") });
    expect((await sendEvent(uniqueId("evt"), "customer.subscription.created", { id })).status).toBe(
      200,
    );
    expect(await db.select().from(subscription).where(eq(subscription.id, id))).toEqual([]);
  });

  it("lists a failed payment until the invoice is paid", async () => {
    const { organizationId } = await createUser();
    const customer = await createCustomer(organizationId);
    const id = uniqueId("in");
    const invoice = { id, customer, amount_remaining: 1900, currency: "eur", attempt_count: 1 };
    const read = async () =>
      (await db.select().from(failedPayment).where(eq(failedPayment.id, id)))[0];

    mockStripe({ [`/v1/invoices/${id}`]: { ...invoice, status: "open" } });
    await sendEvent(uniqueId("evt"), "invoice.payment_failed", { id });
    expect(await read()).toMatchObject({ amount: 1900, resolvedAt: null });

    mockStripe({ [`/v1/invoices/${id}`]: { ...invoice, status: "paid" } });
    await sendEvent(uniqueId("evt"), "invoice.paid", { id });
    expect((await read())?.resolvedAt).toBeInstanceOf(Date);
  });
});

describe("cancellation", () => {
  /** Gives an organization a subscription, as Stripe reports it. */
  async function subscribe(organizationId: string) {
    const customer = await createCustomer(organizationId);
    const id = uniqueId("sub");
    mockStripe({ [`/v1/subscriptions/${id}`]: fakeSubscription(id, customer) });
    await sendEvent(uniqueId("evt"), "customer.subscription.created", { id });
    /** Answers of Stripe once the subscription is canceled. */
    return {
      [`/v1/subscriptions/${id}`]: fakeSubscription(id, customer, { cancel_at_period_end: true }),
    };
  }

  it("keeps the plan until the end of the period, and confirms it once by email", async () => {
    const { browser, organizationId, email } = await createUser({ locale: "fr" });
    const calls = mockStripe(await subscribe(organizationId));
    calls.length = 0;
    await browser.ok("POST", "/api/billing/cancel");
    expect(calls[0]).toMatchObject({ method: "POST", body: "cancel_at_period_end=true" });
    expect(await browser.ok("GET", "/api/billing")).toMatchObject({
      plan: paidPlan,
      subscription: { cancelAtPeriodEnd: true },
    });
    await browser.ok("POST", "/api/billing/cancel");
    const emails = await readEmails(email);
    expect(emails.filter(({ subject }) => subject.includes("résilié"))).toHaveLength(1);
    expect(emails.at(-1)?.text).toContain("UTC+");
  });

  it("refuses without a subscription, and changes nothing when Stripe fails", async () => {
    const { browser, organizationId } = await createUser();
    expect(await readError(await browser.send("POST", "/api/billing/cancel"))).toEqual({
      status: 404,
      code: "billing.no_subscription",
    });
    await subscribe(organizationId);
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockStripe({});
    expect((await browser.send("POST", "/api/billing/cancel")).status).toBe(500);
    expect(await browser.ok("GET", "/api/billing")).toMatchObject({
      subscription: { cancelAtPeriodEnd: false },
    });
  });
});

describe("active plan", () => {
  it("counts a free access only while it runs", async () => {
    const { organizationId, id } = await createUser();
    const endsAt = new Date(Date.now() + 60_000);
    await db
      .insert(freeAccess)
      .values({ organizationId, planId: paidPlan, reason: "test", endsAt, grantedBy: id });
    expect(await getActivePlan(db, organizationId)).toBe(paidPlan);
    expect(await getActivePlan(db, organizationId, new Date(endsAt.getTime() + 1))).toBe("free");
  });
});

describe("checkout", () => {
  const choice = { planId: paidPlan, interval: "month" };

  it("opens Stripe in the language of the account", async () => {
    const { browser } = await createUser({ locale: "fr" });
    const calls = mockStripe({
      "/v1/customers": { id: uniqueId("cus") },
      "/v1/prices": { data: [{ id: "price_1" }] },
      "/v1/checkout/sessions": { url: "https://checkout.stripe.com/x" },
    });
    const { url } = await browser.ok<{ url: string }>("POST", "/api/billing/checkout", choice);
    expect(url).toBe("https://checkout.stripe.com/x");
    const sent = new URLSearchParams(
      calls.find(({ path }) => path === "/v1/checkout/sessions")?.body,
    );
    expect(sent.get("locale")).toBe("fr");
    expect(sent.get("line_items[0][price]")).toBe("price_1");
  });

  it.runIf(features.teams)(
    "refuses a plain member, a second subscription and an unknown plan",
    async () => {
      const owner = await createUser();
      const guest = await createUser();
      await join(owner, guest);
      const buy = (person: typeof owner, body: object) =>
        person.browser.send("POST", "/api/billing/checkout", { body });
      expect(await readError(await buy(guest, choice))).toEqual({
        status: 403,
        code: "auth.forbidden",
      });
      expect((await buy(owner, { planId: "gold", interval: "month" })).status).toBe(400);

      const id = uniqueId("sub");
      const customer = await createCustomer(owner.organizationId);
      mockStripe({ [`/v1/subscriptions/${id}`]: fakeSubscription(id, customer) });
      await sendEvent(uniqueId("evt"), "customer.subscription.created", { id });
      expect(await readError(await buy(owner, choice))).toEqual({
        status: 409,
        code: "billing.already_subscribed",
      });
    },
  );

  it("explains that payments are off when Stripe has no key", async () => {
    const { browser } = await createUser();
    const response = await browser.send("POST", "/api/billing/checkout", {
      body: choice,
      env: { STRIPE_SECRET_KEY: "" },
    });
    expect(await readError(response)).toEqual({ status: 503, code: "billing.not_configured" });
  });
});
