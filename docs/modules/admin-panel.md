---

summary: Customers, impersonation, offered accesses, health of the service and audit log, behind three locks.
routes: /api/admin/customers, /api/admin/audit-log, /api/admin/verification, /api/admin/system, /api/account/stop-impersonating
tables: admin_verification, audit_log
code: apps/app/src/server/lib/admin.ts, apps/app/src/server/lib/admin-code.ts, apps/app/src/server/lib/audit.ts, apps/app/src/server/middleware/admin.ts, apps/app/src/server/routes/admin/audit-log.ts, apps/app/src/server/routes/admin/customers.ts, apps/app/src/server/routes/admin/system.ts, apps/app/src/server/routes/admin/verification.ts, apps/app/src/client/admin/layout.tsx, apps/app/src/client/admin/customers.tsx, apps/app/src/client/admin/customer.tsx, apps/app/src/client/admin/system.tsx, apps/app/src/client/admin/audit-log.tsx, apps/app/src/client/components/ImpersonationBanner.tsx
---

# Admin panel

It is a separate chunk of the dashboard, loaded only on `/admin`. The server checks three locks at each request:

1. Cloudflare Access, whose token the API checks again. Skipped in local.
2. A confirmed address of `ADMIN_EMAILS` with the platform role `admin`. Removing it from the list closes the panel at once.
3. A code of six digits, emailed to this session. It lasts 10 minutes and 5 attempts, and opens the panel for 12 hours.

What an admin does:

- find a customer, block an account, sign it out everywhere;
- offer a paid plan until a date, which never counts as revenue;
- sign in as a customer for one hour at most, in a session marked with the ID of the admin. Every page shows a banner, and the server refuses payments, password or email changes, the export and the deletion.

Each action that changes something writes to `audit_log`: who, what, on whom, when. Nothing edits or deletes it. The admin routes of Better Auth stay closed because they would bypass this log.

## Use it

A new route under `/api/admin` gets the three locks by itself. Put `auditEntry` in the same `db.batch` as the change. Only the admin routes may read across organizations.

## Settings

- Secrets `ADMIN_EMAILS`, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`.
