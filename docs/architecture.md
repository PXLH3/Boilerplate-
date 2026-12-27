# Architecture

How the parts work together. The rules to follow are in [`CLAUDE.md`](../CLAUDE.md), and the API contract is in [`generated/openapi.json`](./generated/openapi.json).

## Two Workers

- **`apps/web`** serves the public site. Every page is static HTML built by Astro, without a database.
- **`apps/app`** serves the dashboard as static files, and runs the Hono API for `/api/*`. A cron saves the KPIs of the day before, just after midnight UTC.

Both read `packages/config`, which gives the names and addresses of each environment. `cf build --mode <environment>` selects `staging` or `production`. Any other mode is `local`.

## A request to the API

1. `app.ts` adds the security headers, opens the database, refuses cross-site requests and applies the rate limit by IP address.
2. Middlewares of the route read the session, the active organization and the role.
3. Zod validates the input. Business code runs with the `organizationId` of the session, never one sent by the browser.
4. An `ApiError` becomes a stable code, translated by the front end in `client/lib/errors.ts`. Any other error is logged and answered as `internal`.

`AppType` gives the types of the routes to the front end, so a changed route breaks the type check of the pages that use it.

## Sign-in and organizations

Better Auth handles accounts, sessions, organizations and invitations, under `/api/auth/*`. A signup creates a personal organization named `personal-<user ID>`. An email must be confirmed before the first sign-in. Turnstile protects the public forms outside local.

`packages/db/src/schema/auth.ts` is generated from the options of `server/lib/auth.ts`, through `better-auth.config.ts`.

## Payments

```
Checkout or portal → Stripe → webhook → D1 → access.ts
```

- The browser never decides that a payment succeeded. Only the signed webhook writes the subscription.
- For each event, the server reads the current state of the subscription or invoice from Stripe instead of trusting the event. Late, repeated or unordered events are therefore harmless.
- `stripe_event` stores the ID and the status of each event. A failed one is retried by Stripe, or from the admin panel.
- `access.ts` decides the active plan from the subscription and the offered accesses. Nothing else does.
- Prices are found by lookup key, so no price ID is stored in the code.

## Files

The browser uploads to the API, which checks the size and the quota, writes the content to R2, then the row to D1. If the row fails, the content is deleted. Downloads go through the API, which checks the organization.

## Emails

`email.ts` is the only sender. In production it uses Cloudflare Email Service. Elsewhere it stores the message in R2 under `outbox/`, where tests and developers read it.

## Admin panel

It is a separate chunk of the dashboard, loaded only on `/admin`. Cloudflare Access protects the paths, the API checks the Access token again, then `ADMIN_EMAILS` with the platform role, then the code emailed to this session. Each action writes to `audit_log`. The admin routes of Better Auth are closed because they would bypass this log.

An impersonation is a session of one hour at most, marked with the ID of the admin. The server refuses sensitive actions during it.

## A/B test

The home page of the public site asks `/api/experiments/home` for the running test, from its own origin. The API identifies the visitor with a keyed hash, so no cookie is needed, and counts one view and one click each. Stopping a test keeps the totals and deletes the visitors. A winning version is copied by hand into `packages/i18n`.

## Personal data

`routes/account.ts` holds the export and the deletion of an account. Deleting an account removes its organizations without another member, their files and their Stripe customers, then its rows. Foreign keys delete the dependent rows.
