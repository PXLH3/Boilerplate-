---

summary: Only sender of the transactional emails, in the language of the person, with a log of 90 days.
routes: /api/admin/emails
tables: email_log
code: apps/app/src/server/lib/email.ts, apps/app/src/server/emails/, apps/app/src/client/admin/emails.tsx
---

# Emails

`sendEmail` of `lib/email.ts` is the only sender. In production it uses Cloudflare Email Service. Elsewhere it sends nothing: it stores the message in R2 under `outbox/`, where tests and developers read it.

Every attempt is written to `email_log`, kept 90 days, exported and deleted with the account.

## Use it

Write a file in `emails/` that returns `renderEmail(...)` with its translated texts, then call `sendEmail`. `renderEmail` escapes every value and builds the text and HTML versions.

## Settings

- `senderEmail` in `site.ts`. Its domain must be enabled in Cloudflare Email Service.

## Limits

- The sending itself was never tried for real.
