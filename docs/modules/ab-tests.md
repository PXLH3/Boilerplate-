---

summary: Compares versions of the title, subtitle and button of the home page, without any cookie.
routes: /api/experiments, /api/admin/experiments
tables: experiment, experiment_visitor
code: apps/app/src/server/lib/ab.ts, apps/app/src/server/lib/experiments.ts, apps/app/src/server/routes/experiments.ts, apps/app/src/server/routes/admin/experiments.ts, apps/web/src/components/AbTest.astro, apps/app/src/client/admin/experiments.tsx
---

# A/B tests

The home page asks `/api/experiments/home` for the running test, from its own origin. The API identifies the visitor with a keyed hash, so no cookie is needed, and counts one view and one click each. Robots are left out.

- One test at a time, in one language, with four versions at most. The first one is the current text.
- `lib/ab.ts` computes how many views each version needs to see an improvement of 20 %. No winner is named before.
- Stopping a test keeps the totals and deletes the visitors. A winning version is copied by hand into `packages/i18n`.
