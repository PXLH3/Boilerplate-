---

summary: Daily job, alerts every ten minutes, and Workflows for the work that lasts more than 30 seconds.
code: apps/app/src/server/cron.ts, apps/app/src/server/lib/workflow.ts, apps/app/workflows.config.ts, packages/config/src/schedules.ts
---

# Regular and long jobs

`cron.ts` runs just after midnight UTC: it saves the KPIs of the day before, erases old logs and old claims of the free plan, and follows the withdrawals. Every ten minutes, it sends the alerts. A job that fails is reported and does not stop the next one.

Cloudflare cancels `waitUntil` 30 seconds after the answer. A longer job is a Workflow: each step is saved, tried again on failure, and can wait for hours. A step can run twice, so it must give the same result the second time. Keep identifiers in its parameters and results, not personal data: read that from D1 or R2.

## Use it

Export a class that extends `ReportedWorkflow` from `src/saas/workflows.ts`, so that a failure reaches the admins, and add its settings to `workflow-settings.ts`. With `schedules`, it is also the way to add a regular job to a SaaS. `workflows.config.ts` declares them with the region of the database, and erases finished instances after 3 days.

## Limits

- The local version does not resume a Workflow by itself after a restart.
