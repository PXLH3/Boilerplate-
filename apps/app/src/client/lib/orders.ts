import { m } from "@repo/i18n/messages";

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
  if (item === "lifetime") return m.product_lifetime();
  if (item === "merch") return m.product_merch();
  return m.orders_subscription();
}
