---

summary: Monthly revenue, subscribers, churn, signups and activation, with one snapshot per day.
routes: /api/admin/kpis
tables: activation, kpi_daily
code: apps/app/src/server/lib/metrics.ts, apps/app/src/server/routes/admin/kpis.ts, packages/config/src/activation.ts, apps/app/src/client/admin/overview.tsx
---

# KPIs

The overview of the admin panel shows the last 30 days, the history of each day and the payments that failed. `lib/metrics.ts` holds the formula of each KPI in the comment of its function.

- Monthly revenue adds the paying subscriptions, with a yearly amount divided by 12. Trials, offered accesses, discounts and taxes are left out. Stripe stays the reference.
- Activation is the share of the signups whose personal organization did the key action of the product.
- The daily job saves the day before in `kpi_daily`.

## Use it

Call `recordActivation(db, organizationId, action)` after the key action of the SaaS. Any other action does nothing.

## Settings

- `activation.ts` names the action.
