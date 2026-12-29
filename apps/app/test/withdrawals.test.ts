import { env } from "cloudflare:workers";
import { features } from "@repo/config/features";
import { site } from "@repo/config/site";
import { salesOrder, subscription, withdrawal } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getActivePlan } from "../src/server/lib/access.ts";
import { followWithdrawals, listContracts } from "../src/server/lib/withdrawals.ts";
import {
  createUser,
  db,
  join,
  lifetimeProduct,
  paidPlan,
  password,
  physicalProduct,
  readEmails,
  readError,
  type TestUser,
} from "./helpers.ts";
import { createCustomer, fakeSubscription, mockStripe, sendEvent } from "./stripe.ts";

afterEach(() => vi.restoreAllMocks());

const dayMs = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * dayMs);
const uniqueId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
const unavailable = { status: 409, code: "withdrawal.not_available" };

/** Subscribes an organization, as Stripe reports it. `renew` reports one more paid invoice. */
async function subscribe({ organizationId }: TestUser, overrides: object = {}) {
  const customer = await createCustomer(organizationId);
  const id = uniqueId("sub");
  const active = fakeSubscription(id, customer, overrides);
  mockStripe({ [`/v1/subscriptions/${id}`]: active });
  await sendEvent(uniqueId("evt"), "customer.subscription.created", { id });
  const renew = async () => {
    const invoiceId = uniqueId("in");
    const parent = { subscription_details: { subscription: id } };
    const paid = { status: "paid", amount_paid: 1900, currency: site.currency };
    mockStripe({
      [`/v1/subscriptions/${id}`]: active,
      [`/v1/invoices/${invoiceId}`]: { id: invoiceId, customer, parent, ...paid },
      "/v1/invoice_payments": { data: [{ payment: { payment_intent: uniqueId("pi") } }] },
    });
    await sendEvent(uniqueId("evt"), "invoice.paid", { id: invoiceId });
    const [order] = await db.select().from(salesOrder).where(eq(salesOrder.stripeId, invoiceId));
    if (!order) throw new Error("No sale was recorded");
    return order;
  };
  return { id, customer, renew };
}

/** Records a product paid once, without going through Stripe. */
async function buy({ organizationId, email }: TestUser, item = "", values: object = {}) {
  const [order] = await db
    .insert(salesOrder)
    .values({
      organizationId,
      kind: "one_time",
      stripeId: uniqueId("cs"),
      item,
      amount: 2500,
      tax: 0,
      currency: site.currency,
      buyerName: "Ada",
      buyerEmail: email,
      ...values,
    })
    .returning();
  if (!order) throw new Error("No sale was recorded");
  return order;
}

const ask = (person: TestUser, contractId: string) =>
  person.browser.send("POST", "/api/withdrawals", { body: { contractId, name: "Ada Lovelace" } });

/** Answers of Stripe for a subscription that is active, then canceled. */
function mockCancellation(id: string, customer: string) {
  const answers = { [`/v1/subscriptions/${id}`]: fakeSubscription(id, customer) as unknown };
  const calls = mockStripe(answers);
  const push = calls.push.bind(calls);
  calls.push = (...added) => {
    if (added.some(({ method }) => method === "DELETE")) {
      const ended = { status: "canceled", ended_at: Math.floor(Date.now() / 1000) };
      answers[`/v1/subscriptions/${id}`] = fakeSubscription(id, customer, ended);
    }
    return push(...added);
  };
  return calls;
}

/** Emails received by the support team about a customer. */
const readNotices = async ({ email }: TestUser) =>
  (await readEmails(site.supportEmail)).filter(({ text }) => text.includes(email));

describe("withdrawal of a subscription", () => {
  it("ends the plan at once, sends a dated receipt and leaves the refund to an admin", async () => {
    const person = await createUser({ locale: "fr" });
    const { id, customer, renew } = await subscribe(person);
    const order = await renew();
    expect(await person.browser.ok("GET", "/api/withdrawals")).toMatchObject({
      contracts: [{ id, item: paidPlan, amount: 1900 }],
      requests: [],
    });

    const calls = mockCancellation(id, customer);
    expect((await ask(person, id)).status).toBe(201);
    expect(calls.filter(({ method }) => method === "DELETE")).toHaveLength(1);
    expect(await getActivePlan(db, person.organizationId)).toBe("free");
    const [ended] = await db.select().from(subscription).where(eq(subscription.id, id));
    expect(ended?.status).toBe("canceled");

    const receipt = (await readEmails(person.email)).at(-1);
    expect(receipt?.subject).toContain("rétractation");
    for (const expected of ["Ada Lovelace", person.email, "UTC+", "je renonce"]) {
      expect(receipt?.text).toContain(expected);
    }
    expect(await readNotices(person)).toHaveLength(1);
    expect(await readError(await ask(person, id))).toEqual(unavailable);

    const refundBy = expect.any(String);
    expect(await person.browser.ok("GET", "/api/withdrawals")).toMatchObject({
      contracts: [],
      requests: [{ item: paidPlan, refundBy }],
    });
    const admin = await createUser({ admin: true });
    const [first] = await admin.browser.ok<object[]>("GET", "/api/admin/orders");
    expect(first).toMatchObject({ id: order.id, refundBy });
    mockStripe({ "/v1/refunds": { id: "re_1" } });
    await admin.browser.ok("POST", `/api/admin/orders/${order.id}/refund`);
    expect(await person.browser.ok("GET", "/api/withdrawals")).toMatchObject({
      requests: [{ refundBy: null }],
    });
  });

  it("closes a few days after the 14 days, and a renewal does not open it again", async () => {
    const person = await createUser();
    const { id, renew } = await subscribe(person);
    const first = await renew();
    expect(await listContracts(db, person.organizationId, inDays(17))).toHaveLength(1);
    expect(await listContracts(db, person.organizationId, inDays(20))).toEqual([]);

    await db
      .update(salesOrder)
      .set({ createdAt: inDays(-31) })
      .where(eq(salesOrder.id, first.id));
    await renew();
    expect(await listContracts(db, person.organizationId)).toEqual([]);
    expect(await readError(await ask(person, id))).toEqual(unavailable);
  });

  it("covers a trial that is not paid yet", async () => {
    const person = await createUser();
    const { id } = await subscribe(person, { status: "trialing" });
    expect(await listContracts(db, person.organizationId)).toMatchObject([{ id, amount: null }]);
  });

  it("finishes later what Stripe refused, and reminds the support team only once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const person = await createUser();
    const { id, customer, renew } = await subscribe(person);
    await renew();
    mockStripe({});
    expect((await ask(person, id)).status).toBe(201);
    // The plan stops for the customer, even when Stripe did not answer.
    expect(await getActivePlan(db, person.organizationId)).toBe("free");

    const calls = mockCancellation(id, customer);
    await followWithdrawals(env, db, new Date());
    await followWithdrawals(env, db, new Date());
    expect(calls.filter(({ method }) => method === "DELETE")).toHaveLength(1);
    expect(await readNotices(person)).toHaveLength(1);
    await followWithdrawals(env, db, inDays(11));
    await followWithdrawals(env, db, inDays(12));
    const notices = await readNotices(person);
    expect(notices.map(({ subject }) => subject)).toHaveLength(2);
  });
});

describe("withdrawal of a product paid once", () => {
  it.runIf(lifetimeProduct)("takes the plan back before the refund", async () => {
    const person = await createUser();
    const order = await buy(person, lifetimeProduct?.id);
    expect(await getActivePlan(db, person.organizationId)).toBe(lifetimeProduct?.plan);
    const calls = mockStripe({});
    expect((await ask(person, order.id)).status).toBe(201);
    expect(calls).toEqual([]);
    expect(await getActivePlan(db, person.organizationId)).toBe("free");
  });

  it.runIf(physicalProduct)("waits for the delivery of a parcel", async () => {
    const person = await createUser();
    const address = { shippingAddress: "1 rue A", createdAt: inDays(-60) };
    const order = await buy(person, physicalProduct?.id, address);
    const list = () => listContracts(db, person.organizationId);
    expect(await list()).toMatchObject([{ id: order.id, until: null }]);
    const ship = (shippedAt: Date) =>
      db.update(salesOrder).set({ shippedAt }).where(eq(salesOrder.id, order.id));
    await ship(inDays(-29));
    expect(await list()).toHaveLength(1);
    await ship(inDays(-40));
    expect(await list()).toEqual([]);
  });

  it("ignores a refunded sale and a lost dispute", async () => {
    const person = await createUser();
    await buy(person, "x", { status: "refunded" });
    await buy(person, "x", { disputeStatus: "lost" });
    expect(await listContracts(db, person.organizationId)).toEqual([]);
  });
});

describe("rights", () => {
  it("is refused to a company, and to another organization", async () => {
    const person = await createUser();
    const stranger = await createUser();
    const order = await buy(person, "x");
    expect(await readError(await ask(stranger, order.id))).toEqual(unavailable);
    const profile = await person.browser.ok<object>("GET", "/api/billing/profile");
    await person.browser.ok("PUT", "/api/billing/profile", { ...profile, type: "company" });
    expect(await person.browser.ok("GET", "/api/withdrawals")).toMatchObject({ contracts: [] });
    expect(await readError(await ask(person, order.id))).toEqual(unavailable);
  });

  it.runIf(features.teams)("is refused to a plain member", async () => {
    const owner = await createUser();
    const guest = await createUser();
    await join(owner, guest);
    const order = await buy(owner, "x");
    expect(await readError(await ask(guest, order.id))).toEqual({
      status: 403,
      code: "auth.forbidden",
    });
  });

  it("is exported with the account, and kept as a proof after its deletion", async () => {
    const person = await createUser();
    const order = await buy(person, "x");
    await ask(person, order.id);
    const data = await person.browser.ok<{ withdrawals: object[] }>("GET", "/api/account/export");
    expect(data.withdrawals).toMatchObject([{ contractId: order.id, name: "Ada Lovelace" }]);
    await person.browser.ok("DELETE", "/api/account", { password });
    expect(
      await db.select().from(withdrawal).where(eq(withdrawal.contractId, order.id)),
    ).toHaveLength(1);
  });
});
