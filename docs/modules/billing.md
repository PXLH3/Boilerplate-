---

summary: Subscriptions with Stripe: payment page, cancellation, customer portal, webhook and the plan that is active.
routes: /api/billing, /api/webhooks, /api/admin/webhooks, /api/admin/subscriptions
tables: billing_customer, billing_profile, subscription, free_access, failed_payment, stripe_event
code: apps/app/src/server/lib/access.ts, apps/app/src/server/lib/stripe.ts, apps/app/src/server/lib/items.ts, apps/app/src/server/routes/billing.ts, apps/app/src/server/routes/webhooks.ts, apps/app/src/server/routes/admin/webhooks.ts, packages/config/src/plans.ts, packages/config/src/commerce.ts, apps/app/src/client/routes/billing.tsx, apps/app/src/client/components/CancelSubscription.tsx, apps/app/src/client/components/BillingProfile.tsx, apps/app/src/client/admin/payments.tsx, apps/web/src/views/Pricing.astro
---

# Plans and subscriptions

```
Checkout or portal → Stripe → webhook → D1 → access.ts
```

- The browser never decides that a payment succeeded. Only the signed webhook writes the subscription.
- For each event, the server reads the current state from Stripe instead of trusting the event. Late, repeated or unordered events are therefore harmless.
- `stripe_event` stores the ID and the status of each event. A failed one is sent again by Stripe, or run again from the admin panel for 30 days.
- `lib/access.ts` decides the active plan: the highest one among the subscription, the products bought for life and the accesses offered by an admin. Nothing else may decide it.
- Prices are found by lookup key, `<plan>_<interval>`, so no price ID is stored in the code.
- **Cancel** stops the renewal. The plan stays active until the end of the paid period, and an email confirms it. French law asks for this button.

## Use it

In a route, `getPlan(await getActivePlan(db, organizationId)).limits` gives what the organization may use.

## Settings

- `plans.ts`: plans, prices and limits. Names and descriptions are in `packages/i18n/saas`.
- `commerce.ts`: `seller` decides who sells, the publisher or Stripe with Managed Payments. `automaticTax` and `trialDays` complete it. Read [French invoices](../french-invoices.md) first.
- Secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. The events to enable are in the readme of the boilerplate.

## Limits

- Never tried with a real Stripe account.
