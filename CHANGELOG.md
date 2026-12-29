# Changelog

What each version of the boilerplate brings to a SaaS. A version always has the sections that apply to it, in this order:

- **Security**: merge it now, in every SaaS.
- **Action required**: what to do in each SaaS besides the merge, such as a Stripe setting or a new secret.
- **New**: a new module is off until `features.ts` turns it on.
- **Fixed**

## 0.16.0 (2026-12-29)

### Action required

- Run `pnpm docs:modules` after the merge. If your SaaS has its own tables, its own routes or files in `apps/app/src/saas/server`, `pnpm check` and the commit fail until a page of `docs/modules/saas` describes them: see [Documentation of the modules](./docs/documentation.md).

### New

- `docs/modules`: one page per module, which tells how it works, how to use it, its settings and its limits. It replaces the sections of `docs/architecture.md` about each module.
- `docs/generated/modules.md`: the index of these pages, with the modules that are on. `CLAUDE.md` imports it, so an agent knows every module from the start of a session.
- `pnpm docs:check`, in `pnpm check` and before each commit, refuses a switch, a route, a table or a server file that no page describes, and a page about something that is gone.
- A hook of Claude Code writes the index again when a page or a switch changes, and names the page to correct when the code of a module changes.

## 0.15.0 (2026-12-29)

### New

- `features.limitFreeUse`: the free plan and the trial go to one organization per person. A second account is recognized by its mailbox, its browser or its network, and a throwaway email address is refused. It can still sign up and pay. The pricing page, the terms and the privacy policy then say so. A cookie is set: have a lawyer confirm that it needs no consent in your case.
- `freeOrganizationsPerMonth` in `commerce.ts`: the most organizations that can use the free plan in a month, to cap what it costs. The admins get an alert when the last place is taken.
- A SaaS whose free plan costs money calls `requireFreeUse` before spending: see [One free plan per person](./docs/modules/free-plan.md).

## 0.14.1 (2026-12-29)

### Fixed

- Creating an organization failed on a page opened over HTTP outside `localhost`, such as a local server reached through a private network. Production uses HTTPS and was not affected.

## 0.14.0 (2026-12-29)

### Security

- A user removed from the organization created at their own signup, and member of no other, became its owner again at the next request. They now get a new organization.

### Action required

- Each plan of `plans.ts` has a new limit, `members`: people in one organization, pending invitations included. Until now it was 100 for every plan. Members already there stay, whatever the new limit.

### New

- Number of members per plan, shown on the pricing page and on the team page, and checked by the server.
- Team page: a manager renames the organization, a member leaves it, and an owner deletes it with its files, its tickets and its subscription, after typing their password.

### Fixed

- The name of an organization has 100 characters at most, checked by the server too.
- The team page works again for someone who was removed from the organization on screen.

## 0.13.1 (2026-12-29)

### Action required

- Merge this version, not 0.11.0, 0.12.0 or 0.13.0: the check of the common code refuses these three.

### Fixed

- `pnpm release` refuses a common file that is not staged. The list of common files of the last three versions had an old `CHANGELOG.md`.

## 0.13.0 (2026-12-29)

### Action required

- The privacy page now names Have I Been Pwned. If the SaaS replaces that page, copy `privacy_password_check` into it.

### New

- A new password that appears in a public leak is refused, at signup, on a change and on a reset. The passwords already in use still work.
- List of the connected devices in the settings, each with a button to sign it out.

## 0.12.0 (2026-12-29)

### Action required

- Make each Workflow of the SaaS extend `ReportedWorkflow` of `server/lib/workflow.ts`, and rename its `run` to `work`. Without it, nobody hears about its failures.
- The deployment creates a second bucket, `<slug>-backup-<environment>`, and two Workflows. Neither has been tried on a real account yet.
- Every file of a customer needs a row in the `file` table and its content under `getFileKey`, otherwise the restoration does not know it.
- Practise the restoration on staging before the launch: `docs/restore.md`. If the SaaS replaces the texts of the privacy page, check that they agree with the new section on backups.

### New

- Alert emails to the addresses of `ADMIN_EMAILS`, at most once per hour: errors of the API, of the regular jobs and of the Workflows, badly processed payments, backup that stopped.
- Copy of the files each night, erased files kept for 30 days at most, and a Workflow that restores them.
- `docs/restore.md`, to restore the files and the database.

### Fixed

- A regular job that fails no longer stops the ones that follow it.

## 0.11.0 (2026-12-29)

### Action required

- `commerce.ts` has a new setting, `seller`. Keep `"self"` unless Stripe Managed Payments is on for this SaaS: read `docs/french-invoices.md` first.
- Have the new texts of the terms checked by a lawyer: right of withdrawal, cancellation and withdrawal form. If the SaaS replaces `privacy_data_body` or `terms_payment_body`, copy the changes into its own text.
- Answer each email "Withdrawal: refund before…" from the sales page of the admin panel. The law gives 14 days.

### New

- Withdrawal within 14 days for individuals, as French law asks since June 2026: link in the footer of the site and on the billing page, dated receipt by email, refund by an admin.
- Cancellation of a subscription from the billing page, confirmed by email, without going through Stripe.
- `seller: "stripe"`, which lets Stripe Managed Payments sell the digital products and handle their taxes.
- `docs/french-invoices.md`, on the French electronic invoices.

## 0.10.0 (2026-12-29)

### Action required

- The Worker now declares Workers AI, and the Workflows of the SaaS. If a deployment refuses the token of GitHub, add the right that its error names: this has not been tried on a real account yet.
- Move any work of the SaaS that can last more than 30 seconds out of `waitUntil`, into a Workflow.

### New

- A place for the Workflows of each SaaS, `src/saas/workflows.ts` and `workflow-settings.ts`: long jobs made of steps that are saved and tried again. They can also run on a schedule. In the tests, `env.<class>` gives each one to `introspectWorkflow`.
- `features.imageCheck`: Workers AI checks each uploaded image and refuses the forbidden ones. The privacy policy then says so. It is a filter that can be wrong, not a certified tool to detect illegal content.
- `askAboutImages` in `lib/ai.ts`, for the questions that a SaaS asks about its images.

## 0.9.2 (2026-12-29)

### Action required

- If `pnpm common:check` lists files after the merge, remove them from `boilerplate-exceptions.json`: this version, or an earlier one, already brings their repair.

### New

- In a SaaS, Claude Code cannot edit a common file any more. It is told to repair it in the boilerplate, instead of learning it at the commit.
- `pnpm common:check` refuses an exception that is no longer needed, and shows the others with their reason.

## 0.9.1 (2026-12-29)

### Fixed

- A SaaS that sells no one-time product compiles: `products` can be empty in `commerce.ts`.
- The storage test reads the limit of the free plan, instead of supposing 50 MB.

## 0.9.0 (2026-12-28)

First numbered version. It becomes 1.0.0 once it has run on a real Cloudflare account and taken a test payment on Stripe.

### Action required

- Add the events `charge.dispute.created`, `charge.dispute.updated` and `charge.dispute.closed` to the Stripe webhook. The whole list is in `README.md`.

### New

- Payment disputes: the admin panel shows them with their deadline, a lost one takes back a plan bought for life, and a refund is refused meanwhile.
- One place for the code, tables, texts and pages of each SaaS: the `saas` folders.
- `pnpm common:check` refuses a change of the common code in a SaaS.
- The tests run with every module on, then off.

### Fixed

- A subscription sale is recorded under its own plan, instead of always `pro`.
