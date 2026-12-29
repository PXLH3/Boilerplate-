---

summary: Records the unexpected errors and emails the admins about them, at most once per hour.
routes: /api/health
tables: error_log, alert
code: apps/app/src/server/lib/alerts.ts, apps/app/src/server/routes/health.ts
---

# Errors and alerts

`lib/alerts.ts` saves each unexpected error in `error_log`: of the API, of a regular job, or of a Workflow that extends `ReportedWorkflow`. Every ten minutes, a cron emails the addresses of `ADMIN_EMAILS` the errors, the badly processed payments and a late backup that came since the last alert, at most once per hour.

These emails name the route and the kind of error, never its message, which could hold personal data. The message goes only to the console, where Cloudflare keeps it. The errors are kept 30 days.

## Use it

`reportError(db, error, { method, route })` for a caught error that an admin must know. `console.error` for the others.

## Limits

- Nothing here can tell that the whole service is down, because it would be down too. That takes a monitor outside Cloudflare, on `/api/health`.
