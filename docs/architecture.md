# Architecture

How the parts work together. The rules to follow are in [`CLAUDE.md`](../CLAUDE.md), and the API contract is in [`generated/openapi.json`](./generated/openapi.json).

## Two Workers

- **`apps/web`** serves the public site. Every page is static HTML built by Astro, without a database.
- **`apps/app`** serves the dashboard as static files, and runs the Hono API for `/api/*`. `cron.ts` runs its regular jobs: just after midnight UTC, it saves the KPIs of the day before, erases old logs and old claims of the free plan, and follows the withdrawals.

Both read `packages/config`, which gives the names and addresses of each environment. `cf build --mode <environment>` selects `staging` or `production`. Any other mode is `local`.

## Common code and SaaS code

Every SaaS starts as a copy of this repository and keeps merging its new versions. So each one leaves the common code alone, and puts what is its own in a `saas` folder that the boilerplate keeps almost empty:

| What                                                                  | Where                                                    |
| --------------------------------------------------------------------- | -------------------------------------------------------- |
| Business rules and calls to services                                  | `apps/app/src/saas/routes.ts`, under `/api/saas`         |
| Secrets and Cloudflare resources                                      | `apps/app/src/saas/bindings.ts`                          |
| Long or regular jobs, as Workflows                                    | `apps/app/src/saas/workflows.ts` and its settings        |
| Error codes and their messages                                        | `apps/app/src/saas/errors.ts` and `client/errors.ts`     |
| Dashboard and other pages of the app                                  | `apps/app/src/saas/client`                               |
| Tables and migrations                                                 | `packages/db/saas`                                       |
| Texts, own or replacing a common one, and names of plans and products | `packages/i18n/saas`                                     |
| Home page and menu of the public site                                 | `apps/web/src/saas`                                      |
| Other public pages and articles                                       | new files in `apps/web/src/pages` and `src/content/blog` |
| Colors                                                                | `packages/ui/src/saas/theme.css`                         |

Names that the boilerplate could take later carry a prefix: `saas_` for a table or a text, `saas.` for an error code. The migrations of a SaaS have their own numbers and their own tracking table, `saas_migrations`, and run after the common ones.

## A request to the API

1. `app.ts` adds the security headers, opens the database, refuses cross-site requests and applies the rate limit by IP address.
2. Middlewares of the route read the session, the active organization and the role.
3. Zod validates the input. Business code runs with the `organizationId` of the session, never one sent by the browser.
4. An `ApiError` becomes a stable code, translated by the front end in `client/lib/errors.ts`. Any other error is logged and answered as `internal`.

`AppType` gives the types of the routes to the front end, so a changed route breaks the type check of the pages that use it.

## Sign-in and organizations

Better Auth handles accounts, sessions, organizations and invitations, under `/api/auth/*`. A signup creates a personal organization named `personal-<user ID>`. A user who later belongs to none gets a new one, under an ID never used before. An email must be confirmed before the first sign-in. Turnstile protects the public forms outside local.

The plan sets how many people an organization can have. A pending invitation takes a place. When a plan gets smaller nobody is removed: only new people are refused.

From the team page, a manager renames the organization and a member leaves it, except its only owner. An owner deletes it with their password, through `routes/organization.ts`: payments first, then files, then rows, for all its members. The only organization of a user is deleted with their account.

`packages/db/src/schema/auth.ts` is generated from the options of `server/lib/auth.ts`, through `better-auth.config.ts`.

The settings list the devices where the user is signed in, from the `session` table, and sign out the ones they choose. `routes/sessions.ts` never gives a token to the browser, unlike the routes of Better Auth.

A new password that appears in a public leak is refused, at signup, on a change and on a reset. `lib/leaked-password.ts` asks Have I Been Pwned, which only receives five characters of a hash. When this service does not answer within 3 seconds, the password is accepted.

## Payments

```
Checkout or portal → Stripe → webhook → D1 → access.ts
```

- The browser never decides that a payment succeeded. Only the signed webhook writes the subscription.
- For each event, the server reads the current state of the subscription or invoice from Stripe instead of trusting the event. Late, repeated or unordered events are therefore harmless.
- `stripe_event` stores the ID and the status of each event. A failed one is retried by Stripe, or from the admin panel.
- `access.ts` decides the active plan from the subscription and the offered accesses. Nothing else does.
- Prices are found by lookup key, so no price ID is stored in the code.
- `seller` in `commerce.ts` decides who sells: the publisher, or Stripe with Managed Payments. Physical products always stay with the publisher. See [`french-invoices.md`](./french-invoices.md).

## Free plan, once per person

With `features.limitFreeUse`, one person gets the free plan and the trial for a single organization. `lib/free-use.ts` compares four things: the account, the mailbox behind the email address, the browser, through a cookie, and the network, which can start three organizations in 30 days. `free_claim` only holds keyed hashes of them. An address of a throwaway service is refused too.

- Nothing is asked at signup. A refused organization still works, can join a team and can buy a plan. The check happens when something free is about to be given: a file, a trial, or what costs money in the SaaS.
- A SaaS route calls `requireFreeUse(c, plan)` before it spends anything, and `findFreeRefusal(c)` to warn beforehand.
- `freeOrganizationsPerMonth` of `commerce.ts` is the real protection of the budget, because someone patient can always pass for two people. It caps what the free plan can cost in a month. The admins get an alert when the last place is taken.
- An admin repairs a mistake by offering an access to the organization.

The list of throwaway services, `lib/temporary-email-domains.json`, is a copy of [disposable-email-domains](https://github.com/disposable-email-domains/disposable-email-domains) (CC0). Copy it again from time to time.

## Leaving a purchase

French law gives a consumer two rights, each with its own button on the billing page:

- **Cancel** stops the renewal. The plan stays active until the end of the paid period, and an email confirms it.
- **Withdraw**, within 14 days and also linked from the footer of the public site, undoes the purchase. `lib/withdrawals.ts` records the request, which counts from that moment, then emails a dated receipt and ends the subscription. `access.ts` takes the plan back at once, even if Stripe does not answer: the daily job finishes the rest. Nothing is refunded automatically. An admin refunds in full from the sales page, where the refunds due come first, and the support address is reminded after 10 days.

A company does not see the second one. The app does not know when a parcel arrives, so a physical product can be withdrawn until 30 days after it is shipped.

## Files

The browser uploads to the API, which checks the size and the quota, writes the content to R2, then the row to D1. If the row fails, the content is deleted. Downloads go through the API, which checks the organization.

With `features.imageCheck`, the upload also asks Workers AI about each image, and refuses it without a clear answer. A SaaS that receives images through its own route calls `isImageAllowed` of `lib/ai.ts` itself, and asks its own questions with `askAboutImages`. Workers AI has no local version: in local, every image is accepted.

Each night, the Workflow `BackupFiles` copies the new files to a second bucket, `BACKUPS`. It compares the two lists of keys, so nothing about it is stored elsewhere. The copy of an erased file moves to `deleted/<day>/`, and disappears 30 days after the deletion at most, as the privacy policy says. `RestoreFiles` puts the lost files back: see [Restore the data](./restore.md).

## Long jobs

Cloudflare cancels `waitUntil` 30 seconds after the answer. A longer job is a Workflow: each step is saved, tried again on failure, and can wait for hours. The classes and their settings are in `src/saas`. They extend `ReportedWorkflow`, so that a failure reaches the admins. `workflows.config.ts` declares them with the region of the database, and erases finished instances after 3 days. A Workflow with `schedules` is also the way to add a regular job to a SaaS.

A step can run twice, so it must give the same result the second time. Keep identifiers in its parameters and results, not personal data: read that from D1 or R2.

## Emails

`email.ts` is the only sender. In production it uses Cloudflare Email Service. Elsewhere it stores the message in R2 under `outbox/`, where tests and developers read it.

## Alerts

`lib/alerts.ts` saves each unexpected error in `error_log`: of the API, of a regular job, or of a Workflow that extends `ReportedWorkflow`. Every ten minutes, a cron emails the addresses of `ADMIN_EMAILS` the errors and the badly processed payments that came since the last alert, at most once per hour. These emails name the route and the kind of error, never its message, which could hold personal data.

Nothing here can tell that the whole service is down, because it would be down too. That takes a monitor outside Cloudflare.

## Admin panel

It is a separate chunk of the dashboard, loaded only on `/admin`. Cloudflare Access protects the paths, the API checks the Access token again, then `ADMIN_EMAILS` with the platform role, then the code emailed to this session. Each action writes to `audit_log`. The admin routes of Better Auth are closed because they would bypass this log.

An impersonation is a session of one hour at most, marked with the ID of the admin. The server refuses sensitive actions during it.

## A/B test

The home page of the public site asks `/api/experiments/home` for the running test, from its own origin. The API identifies the visitor with a keyed hash, so no cookie is needed, and counts one view and one click each. Stopping a test keeps the totals and deletes the visitors. A winning version is copied by hand into `packages/i18n`.

## Personal data

`routes/account.ts` holds the export and the deletion of an account, and `lib/deletion.ts` what it shares with the deletion of an organization. Deleting an account removes its organizations without another member, their files and their Stripe customers, then its rows. Foreign keys delete the dependent rows. The tables of `packages/db/saas` are found in their schema, so they are exported without any other code.
