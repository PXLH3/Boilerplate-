import { products } from "@repo/config/commerce";
import { getUrls } from "@repo/config/site";
import { billingProfile, newsletterSubscriber, salesOrder, user } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getActivePlan } from "../src/server/lib/access.ts";
import {
  Browser,
  createUser,
  db,
  password,
  readError,
  readLink,
  type TestUser,
} from "./helpers.ts";
import { createCustomer, mockStripe, sendEvent } from "./stripe.ts";

afterEach(() => vi.restoreAllMocks());

/** Pays a product once, as Stripe reports it. */
async function buy(owner: TestUser, productId: string, extra: object = {}) {
  const customer = await createCustomer(owner.organizationId);
  const id = `cs_${crypto.randomUUID()}`;
  const paymentIntent = `pi_${crypto.randomUUID()}`;
  const session = {
    id,
    object: "checkout.session",
    mode: "payment",
    payment_status: "paid",
    customer,
    metadata: { productId },
    payment_intent: paymentIntent,
    amount_total: products.find((product) => product.id === productId)?.price,
    total_details: { amount_tax: 0 },
    currency: "eur",
    invoice: { hosted_invoice_url: "https://invoice.example/1" },
    ...extra,
  };
  mockStripe({ [`/v1/checkout/sessions/${id}`]: session, "/v1/refunds": { id: "re_1" } });
  const event = `evt_${id}`;
  expect((await sendEvent(event, "checkout.session.completed", { id })).status).toBe(200);
  expect((await sendEvent(event, "checkout.session.completed", { id })).status).toBe(200);
  const [order] = await db.select().from(salesOrder).where(eq(salesOrder.stripeId, id));
  if (!order) throw new Error("No order was recorded");
  return order;
}

describe("accounts of companies and individuals", () => {
  it("names the organization after the company and remembers the accepted terms", async () => {
    const browser = new Browser();
    const email = `test-agent-${crypto.randomUUID()}@example.com`;
    await browser.ok("POST", "/api/auth/sign-up/email", {
      name: "Ada",
      email,
      password,
      accountType: "company",
      companyName: "Analytical Engines",
    });
    await browser.send("GET", await readLink(email));
    const account = await browser.ok<{ organization: { name: string } }>("GET", "/api/account");
    expect(account.organization.name).toBe("Analytical Engines");
    expect(await browser.ok("GET", "/api/billing/profile")).toMatchObject({
      type: "company",
      legalName: "Analytical Engines",
    });
    const [row] = await db.select().from(user).where(eq(user.email, email));
    expect(row?.termsAcceptedAt).toBeInstanceOf(Date);
  });

  it("is an individual by default, and saves a billing address", async () => {
    const owner = await createUser();
    const profile = await owner.browser.ok<Record<string, string>>("GET", "/api/billing/profile");
    expect(profile["type"]).toBe("individual");
    const saved = { ...profile, city: "Lyon", country: "FR" };
    expect((await owner.browser.send("PUT", "/api/billing/profile", { body: saved })).status).toBe(
      200,
    );
    const [row] = await db
      .select()
      .from(billingProfile)
      .where(eq(billingProfile.organizationId, owner.organizationId));
    expect(row?.city).toBe("Lyon");
    const bad = { ...saved, country: "France" };
    const refused = await owner.browser.send("PUT", "/api/billing/profile", { body: bad });
    expect(await readError(refused)).toEqual({ status: 400, code: "request.invalid" });
  });
});

describe("one-time purchases", () => {
  it("gives the plan for life, once, and takes it back when refunded", async () => {
    const owner = await createUser();
    const order = await buy(owner, "lifetime");
    expect(await getActivePlan(db, owner.organizationId)).toBe("pro");
    const orders = await owner.browser.ok<unknown[]>("GET", "/api/billing/orders");
    expect(orders).toHaveLength(1);
    const stranger = await createUser();
    expect(await stranger.browser.ok("GET", "/api/billing/orders")).toEqual([]);

    const admin = await createUser({ admin: true });
    await admin.browser.ok("POST", `/api/admin/orders/${order.id}/refund`);
    expect(await getActivePlan(db, owner.organizationId)).toBe("free");
    const again = await admin.browser.send("POST", `/api/admin/orders/${order.id}/refund`);
    expect(again.status).toBe(404);
  });

  it("follows a dispute, blocks a second repayment, and takes the plan back when lost", async () => {
    const owner = await createUser();
    const order = await buy(owner, "lifetime");
    const admin = await createUser({ admin: true });
    const id = `dp_${crypto.randomUUID()}`;
    /** Reports the state of the dispute, as Stripe does. */
    const report = (type: string, status: string) => {
      const dispute = { payment_intent: order.paymentIntentId, status };
      mockStripe({
        [`/v1/disputes/${id}`]: { id, ...dispute, evidence_details: { due_by: 1_900_000_000 } },
      });
      return sendEvent(`evt_${crypto.randomUUID()}`, `charge.dispute.${type}`, { id });
    };
    const read = async () => {
      const orders = await admin.browser.ok<{ id: string }[]>("GET", "/api/admin/orders");
      return orders.find((row) => row.id === order.id);
    };

    expect((await report("created", "needs_response")).status).toBe(200);
    expect(await read()).toMatchObject({
      disputeStatus: "open",
      disputeDueAt: "2030-03-17T17:46:40.000Z",
    });
    expect(await getActivePlan(db, owner.organizationId)).toBe("pro");
    const refund = await admin.browser.send("POST", `/api/admin/orders/${order.id}/refund`);
    expect(await readError(refund)).toEqual({ status: 409, code: "order.disputed" });

    await report("updated", "under_review");
    expect(await read()).toMatchObject({ disputeStatus: "open", disputeDueAt: null });
    await report("closed", "lost");
    expect(await read()).toMatchObject({ disputeStatus: "lost" });
    expect(await getActivePlan(db, owner.organizationId)).toBe("free");
    await report("closed", "won");
    expect(await getActivePlan(db, owner.organizationId)).toBe("pro");

    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await report("updated", "from_the_future")).status).toBe(500);
  });

  it("ships a physical product once it has an address", async () => {
    const owner = await createUser();
    const order = await buy(owner, "merch", {
      collected_information: {
        shipping_details: {
          name: "Ada",
          address: { line1: "1 rue A", postal_code: "69001", city: "Lyon", country: "FR" },
        },
      },
    });
    expect(order.shippingAddress).toContain("69001 Lyon");
    const admin = await createUser({ admin: true });
    await admin.browser.ok("POST", `/api/admin/orders/${order.id}/ship`, {
      trackingNumber: "ABC123",
    });
    expect(await owner.browser.ok("GET", "/api/billing/orders")).toMatchObject([
      { trackingNumber: "ABC123" },
    ]);
  });

  it("keeps the sales records when the account is deleted", async () => {
    const owner = await createUser();
    const order = await buy(owner, "lifetime");
    const data = await owner.browser.ok<{ orders: unknown[] }>("GET", "/api/account/export");
    expect(data.orders).toHaveLength(1);
    const [customer] = data.orders;
    expect(customer).toBeDefined();
    mockStripe({});
    await owner.browser.ok("DELETE", "/api/account", { password });
    const [kept] = await db.select().from(salesOrder).where(eq(salesOrder.id, order.id));
    expect(kept?.buyerEmail).toBe(owner.email);
  });
});

describe("optional modules that are off", () => {
  it("does not expose the newsletter, and sells no physical product", async () => {
    const response = await new Browser().send("POST", "/api/newsletter/subscribe", {
      headers: { origin: getUrls("local").web },
    });
    expect(response.status).toBe(404);
    expect(await db.select().from(newsletterSubscriber)).toEqual([]);
    const { browser } = await createUser();
    const purchase = await browser.send("POST", "/api/billing/purchase", {
      body: { productId: "merch" },
    });
    expect(purchase.status).toBe(404);
  });
});
