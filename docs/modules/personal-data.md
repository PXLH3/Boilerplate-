---

summary: Lets a user download their data and delete their account, as the GDPR asks.
routes: /api/account
code: apps/app/src/server/lib/deletion.ts, apps/app/src/server/lib/saas-data.ts, apps/app/src/server/routes/account.ts
---

# Export and deletion of an account

`routes/account.ts` holds both, and `lib/deletion.ts` what it shares with the deletion of an organization.

- The export is a JSON file. It holds no password, token or hash. Billing data belongs to an organization: only its owner exports it.
- The deletion asks for the password, or for a sign-in less than ten minutes old without one. It removes the organizations without another member, their files and their Stripe customers, then the rows. Foreign keys delete the dependent ones.
- The only owner of a team with other members must first give the role to someone.
- What stays: the sales and the withdrawals, for the law, and the claims of the free plan for 30 days, as hashes.

## Use it

A new common table with personal data goes in the export and in the deletion. The tables of `packages/db/saas` are found in their schema, without any other code: they need an `organization_id` that references `organization.id` with `onDelete: "cascade"`, and a test checks it.
