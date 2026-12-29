---

summary: Record of each payment, kept for accounting, with full refunds by an admin and the disputes of the banks.
routes: /api/admin/orders, /api/billing/orders
tables: sales_order
code: apps/app/src/server/routes/admin/orders.ts, apps/app/src/client/admin/orders.tsx
---

# Sales, refunds and disputes

`sales_order` has one row per paid invoice or product. Only the webhook writes it, from the state of Stripe. It has no foreign key: accounting law keeps it 10 years, even after the account is deleted.

- An admin refunds a sale in full. The audit log is written first, and two clicks refund once.
- A disputed sale cannot be refunded: the bank already holds or returned the money. The admin panel shows its deadline. Answer it in the Stripe dashboard.
- A lost dispute or a full refund takes back a plan bought for life. A disputed subscription keeps running until someone cancels it in Stripe.

## Limits

- No partial refund from the admin panel. One made in Stripe is recorded.
