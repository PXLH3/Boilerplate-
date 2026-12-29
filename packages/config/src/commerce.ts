import type { PaidPlanId } from "./plans.ts";

type ShippingCountry =
  "FR" | "BE" | "CH" | "LU" | "DE" | "ES" | "IT" | "NL" | "PT" | "GB" | "US" | "CA";

/** How the SaaS sells. Read by the API and by the public site. */
export const commerce: {
  seller: "self" | "stripe";
  automaticTax: boolean;
  trialDays: number;
  freeOrganizationsPerMonth: number | null;
  shippingCountries: readonly ShippingCountry[];
  shippingPrice: number;
} = {
  /**
   * Who collects the money and the tax of the digital products.
   * `"self"`: you do, with the tax mode below.
   * `"stripe"`: Stripe Managed Payments charges and declares the tax of each country, sends the
   * receipts and answers the disputes, for a higher fee. Read `docs/french-invoices.md` first.
   * Physical products are always sold by you: Stripe refuses them.
   */
  seller: "self",
  /**
   * Tax mode when you are the seller.
   * `false`: the seller does not charge VAT (French "franchise en base"), and invoices say so.
   * `true`: Stripe Tax computes the tax of each country where the seller is registered.
   * Either way, create Stripe prices with `tax_behavior=inclusive`: it cannot change later.
   */
  automaticTax: false,
  /** Free days of the first subscription of an organization. `0` for no trial. */
  trialDays: 0,
  /**
   * Organizations that can use the free plan or a trial in one calendar month, in UTC: the most
   * that they can cost. One that started keeps its place until the end of the month. `null` for no
   * limit. Needs `features.limitFreeUse`.
   */
  freeOrganizationsPerMonth: null,
  /** Countries that physical products are shipped to, as ISO 3166-1 codes. */
  shippingCountries: ["FR", "BE", "CH", "LU", "DE", "ES", "IT", "NL", "PT", "GB", "US", "CA"],
  /** Fixed shipping price, in cents, tax included. */
  shippingPrice: 590,
};

/** Where the database and the files are stored. It cannot change once they are created. */
export const jurisdiction = "eu";

interface Product {
  /** Also the lookup key of its Stripe price. Its name is translated in `packages/i18n`. */
  id: "lifetime" | "merch";
  /** In cents, tax included. Keep it equal to the Stripe price. */
  price: number;
  /** Plan that owning this product gives for life, if any. */
  plan?: PaidPlanId;
  /** Needs a shipping address. Sold only when `features.shipping` is on. */
  physical?: boolean;
}

/** Products paid once. */
export const products: readonly Product[] = [
  { id: "lifetime", price: 49000, plan: "pro" },
  { id: "merch", price: 2500, physical: true },
];
export const productIds = ["lifetime", "merch"] as const;
export type ProductId = (typeof productIds)[number];
