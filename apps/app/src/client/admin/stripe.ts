import { getEnvironment } from "@repo/config/site";

/** Address of a customer in the Stripe dashboard, in test mode outside production. */
export function getStripeCustomerUrl(customerId: string): string {
  const mode = getEnvironment(import.meta.env.MODE) === "production" ? "" : "/test";
  return `https://dashboard.stripe.com${mode}/customers/${customerId}`;
}
