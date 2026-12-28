import type { ProductId } from "@repo/config/commerce";
import type { PlanId } from "@repo/config/plans";
import { m } from "../src/paraglide/messages.js";

type Text = typeof m.plan_free_name;

/** Name and description of each plan of `plans.ts`. A new plan does not compile until it is here. */
export const planNames: Record<PlanId, Text> = {
  free: m.plan_free_name,
  pro: m.plan_pro_name,
};
export const planDescriptions: Record<PlanId, Text> = {
  free: m.plan_free_description,
  pro: m.plan_pro_description,
};

/** Name of each product of `commerce.ts`. */
export const productNames: Record<ProductId, Text> = {
  lifetime: m.product_lifetime,
  merch: m.product_merch,
};
