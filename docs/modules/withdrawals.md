---

summary: Right of a consumer to undo a purchase within 14 days, asked by French law.
routes: /api/withdrawals
tables: withdrawal
code: apps/app/src/server/lib/withdrawals.ts, apps/app/src/server/routes/withdrawals.ts, apps/app/src/client/routes/withdraw.tsx, apps/app/src/client/components/WithdrawLink.tsx
---

# Withdrawal from a purchase

Linked from the footer of the public site and from the billing page. Never hide or rename this link, its label or its confirmation button: the law sets them.

- `lib/withdrawals.ts` records the request, which counts from that moment, emails a dated receipt and ends the subscription. `access.ts` takes the plan back at once, even if Stripe does not answer: the daily job finishes the rest.
- Nothing is refunded automatically. An admin refunds in full from the sales page, where the refunds due come first. The support address is reminded after 10 days, and the law gives 14.
- A company does not see it: the right belongs to individuals.
- A period that ends on a weekend or a holiday runs longer, so 4 extra days stay open.
- The app does not know when a parcel arrives: a physical product can be withdrawn until 30 days after it is shipped.

A `withdrawal` has no foreign key and outlives the account: it proves what was asked and when.
