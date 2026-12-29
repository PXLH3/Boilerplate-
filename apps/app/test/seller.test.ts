import { commerce } from "@repo/config/commerce";
import { features } from "@repo/config/features";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createUser, lifetimeProduct, paidPlan, physicalProduct } from "./helpers.ts";
import { mockStripe } from "./stripe.ts";

const { seller, automaticTax } = commerce;

afterEach(() => {
  Object.assign(commerce, { seller, automaticTax });
  vi.restoreAllMocks();
});

/** Opens a payment page and returns what was sent to Stripe for the customer and the session. */
async function openCheckout(path: "checkout" | "purchase", body: object) {
  const { browser } = await createUser();
  const calls = mockStripe({
    "/v1/customers": { id: `cus_${crypto.randomUUID()}` },
    "/v1/prices": { data: [{ id: "price_1" }] },
    "/v1/checkout/sessions": { url: "https://checkout.stripe.com/x" },
  });
  await browser.ok("POST", `/api/billing/${path}`, body);
  const read = (address: string) =>
    new URLSearchParams(calls.find((call) => call.path === address)?.body);
  return { customer: read("/v1/customers"), session: read("/v1/checkout/sessions") };
}

const plan = { planId: paidPlan, interval: "month" };

/** Options that Managed Payments refuses. */
const refused = ["automatic_tax", "tax_id_collection", "customer_update", "invoice_creation"];
const sentOptions = (session: URLSearchParams) =>
  refused.filter((option) => [...session.keys()].some((key) => key.startsWith(option)));

describe("seller", () => {
  it("sells under the name of the publisher, with the VAT exemption on the invoices", async () => {
    Object.assign(commerce, { seller: "self", automaticTax: false });
    const { customer, session } = await openCheckout("checkout", plan);
    expect(session.has("managed_payments[enabled]")).toBe(false);
    expect(session.get("automatic_tax[enabled]")).toBe("false");
    expect(customer.get("invoice_settings[footer]")).toContain("293 B");
  });

  it("lets Stripe sell a plan, without any option that it refuses", async () => {
    Object.assign(commerce, { seller: "stripe", automaticTax: true });
    const { customer, session } = await openCheckout("checkout", plan);
    expect(session.get("managed_payments[enabled]")).toBe("true");
    expect(sentOptions(session)).toEqual([]);
    expect(customer.has("invoice_settings[footer]")).toBe(false);
  });

  it.runIf(features.oneTimePurchases && lifetimeProduct)(
    "lets Stripe sell a digital product paid once",
    async () => {
      Object.assign(commerce, { seller: "stripe" });
      const { session } = await openCheckout("purchase", { productId: lifetimeProduct?.id });
      expect(session.get("managed_payments[enabled]")).toBe("true");
      expect(sentOptions(session)).toEqual([]);
    },
  );

  it.runIf(features.oneTimePurchases && features.shipping && physicalProduct)(
    "keeps the publisher as the seller of a physical product",
    async () => {
      Object.assign(commerce, { seller: "stripe", automaticTax: false });
      const { session } = await openCheckout("purchase", { productId: physicalProduct?.id });
      expect(session.has("managed_payments[enabled]")).toBe(false);
      expect(session.get("invoice_creation[invoice_data][footer]")).toContain("293 B");
    },
  );
});
