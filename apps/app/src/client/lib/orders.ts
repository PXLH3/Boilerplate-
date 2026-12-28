import { productIds } from "@repo/config/commerce";
import { m } from "@repo/i18n/messages";
import { productNames } from "@repo/i18n/names";

export const orderStatusNames = {
  paid: m.orders_paid,
  partially_refunded: m.orders_partially_refunded,
  refunded: m.orders_refunded,
};

export const disputeStatusNames = {
  inquiry: m.orders_dispute_inquiry,
  open: m.orders_dispute_open,
  lost: m.orders_dispute_lost,
  closed: m.orders_dispute_closed,
};

/** Translated name of what was sold: a product, or a plan for a subscription invoice. */
export function getItemName(item: string): string {
  const product = productIds.find((id) => id === item);
  return product ? productNames[product]() : m.orders_subscription();
}
