# CLAUDE.md

<!-- Keep this file short. A rule belongs here only if an agent gets it wrong without it. -->

SaaS and micro-SaaS boilerplate, fully on Cloudflare. pnpm monorepo, TypeScript.

- `apps/web`: public site in Astro. SEO comes first: complete HTML, as little JavaScript as possible.
- `apps/app`: React + Vite dashboard in `src/client`, admin panel in `src/client/admin`, Hono API in `src/server`.
- `packages/config`: name, domain and plans of the SaaS. Never hardcode these values elsewhere.
- `packages/db`: Drizzle schema and D1 migrations.
- `packages/i18n`: English and French texts, compiled with Paraglide.
- `packages/ui`: shared components, Tailwind and shadcn/ui.

Commands are in the `package.json` files. Cloudflare projects are configured in `cloudflare.config.ts` and run with the `cf` CLI: do not add a `wrangler.jsonc`, the Vite plugin no longer reads it. Files are stored in R2, auth uses Better Auth, payments use Stripe and emails use Cloudflare Email Service.

## Language

- The repository is in English: code, comments, commits, pull requests and docs.
- The product is in English and French: public site, dashboard, emails and error messages shown to users.
- Reply to the person in the language they write in.

## Translations

- Never hardcode text that a user sees. Add it to `packages/i18n/messages/en.json` and `fr.json` in the same change. A key missing in one language blocks the commit.
- Write natural French with correct accents, not a word-for-word translation. Leave room in the layout: French text is often longer.
- The API returns stable error codes, not sentences. The front end translates them.
- Format dates, numbers and prices with `Intl` and the current locale.
- Public site: English at the root, French under `/fr/`, same slugs. Each page has its own title, description and canonical URL, and `hreflang` links to both versions plus `x-default`. Never redirect by browser language or country: show a language switcher.
- A blog post can exist in one language only. In that case, give it no `hreflang` link and never serve it under the other language.
- Dashboard, emails and Stripe Checkout use the language saved on the user account.

## Common code and SaaS code

- The code of one SaaS only (its business rules, calls to other services, tables, texts, home page) goes in the `saas` folders listed in `docs/architecture.md`. In the boilerplate, they stay almost empty.
- In a SaaS, never change the common code: a hook and `pnpm common:check` refuse it. Improve it in the boilerplate, then merge its new version, as in `docs/update-a-saas.md`.
- A module enters the boilerplate only if two SaaS can use it. It is off by default in `features.ts`, and its routes answer `not_found` when it is off. Test both states: `pnpm test:modules`.

## Modules

- Before you change a module, read its page, listed below. It tells what the code does not say in one place: how to use it, its settings and its limits.
- A change that makes a page wrong corrects it in the same commit. A new module has its page: `docs/documentation.md`. The commit is refused while a switch, a route, a table or a server file has none.
- `docs/generated/modules.md` is written by `pnpm docs:modules`. Never edit it by hand.

@docs/generated/modules.md

## Architecture

- The database is the source of truth, then the API, then the front end. Every Hono route declares its inputs and outputs with Zod. The front end uses the typed client and never invents a route or a type.
- When you change a route, regenerate `docs/generated/openapi.json`. Never edit that file by hand.
- Update `docs/architecture.md` only if your change makes it wrong. What concerns one module goes in its page.
- All business data carries an `organizationId`, and every query filters on it. Every signup creates a personal organization. `packages/config` shows or hides teams and roles, but the data model stays the same.
- Three environments: local, staging, production. Each has its own D1 database, R2 buckets and secrets. The `--mode` flag selects one, and bindings are declared for each.
- Stripe can send the same event twice: store its ID with a unique constraint and its status. Ignore an event that was already processed, but let a failed one run again. Processing the same event twice must change nothing.
- Work that can last more than 30 seconds after the answer goes in a Workflow that extends `ReportedWorkflow`, in `src/saas/workflows.ts`: Cloudflare cancels `waitUntil` after that time.
- Workers AI is called only from `src/server/lib/ai.ts`. When it gives no clear answer, refuse or try again: never accept.
- A file of a customer has a row in the `file` table and its content in `FILES`, under `getFileKey`. Otherwise the restoration does not know it: `docs/restore.md`.
- Emails are sent only from `src/server/lib/email.ts`. Outside production, this module sends nothing: it keeps the message so tests can read it.
- Add any new personal data to the account export and deletion. Never log personal data or secrets.
- `packages/db/src/schema/auth.ts` is generated by the Better Auth CLI. Change `better-auth.config.ts` and regenerate it instead of editing it.
- Send caught errors to `console.error`, otherwise they do not show up in error tracking. Use `reportError` of `lib/alerts.ts` when an admin must know: it also feeds the alert emails.

- A `sales_order` has no foreign key: it is kept 10 years after an account is deleted. Only the webhook writes it. A `withdrawal` follows the same rule.
- The withdrawal link in the footer and on the billing page, its label and its confirmation button are asked by French law: never hide or rename them.
- Stripe prices are tax inclusive. `packages/config/src/commerce.ts` sets the tax mode, the trial and the products.

## Admin panel

- `/admin` and `/api/admin/*` have three locks, checked on the server on every request: Cloudflare Access in front, a confirmed address of the `ADMIN_EMAILS` secret with the platform `admin` role, and a code sent by email after the password. Only `/api/admin/verification` is reachable before the code. The admin routes of Better Auth, `/api/auth/admin/*`, stay closed: they would bypass the audit log. This role is separate from organization roles: an organization owner is not an admin.
- Admin routes are the only ones allowed to read across organizations.
- Every admin action that changes something, and every impersonation, is written to the audit log: who, what, on whom, when. Nothing edits or deletes that log.
- Never show passwords, session tokens or full payment details.
- Stripe is the source of truth for revenue. KPIs come from D1 data synced by webhooks, with a daily snapshot. Write the formula of each KPI in the comment of its function.
- Free access lives in its own table with a plan, a reason and an end date, never as a fake Stripe subscription. `src/server/lib/access.ts` is the only place that decides which plan is active. Free access does not count as revenue.
- Impersonation lasts one hour at most and shows a banner on every page. During it, the server refuses payments, password or email changes, data export and account deletion.
- Tickets are open or closed, nothing else. A new customer message emails the support address, and a reply emails the customer.
- `packages/config` defines the activation action of each SaaS.
- A/B tests change the title, subtitle and button of the home page, one test at a time, without any cookie. Statistics are in `server/lib/ab.ts`. No winner is named before the sample is reached.
- `email_log` keeps 90 days, `error_log` and `backup_run` 30 days. An error is stored without its message, which could hold personal data.
- Not included yet: a performance page, ticket priorities. Do not add them unless asked.

## Honesty

- Never hide what you did. No fake success: invented result, rigged test, value hardcoded to pass a test, masked error, or deleted trace of a failure.
- Never claim that something works unless you ran it and saw it work. If it failed, say so and show the error.
- If you are not sure, do not create something by guessing: check the code or the official docs, otherwise ask. Never invent an API, an option or a library.

## Scope

- Change only what the task requires. No extra refactoring, renaming, reformatting or dependency update.
- If you see a problem outside the task, report it at the end without fixing it.
- Uncommitted changes that you did not make belong to someone else: leave them alone.
- Ask before any action on production, secrets, DNS or real data, and before adding a dependency.
- Never edit a migration that is already committed: create a new one.

## Code

- Follow the conventions of the surrounding code, even if you prefer others.
- DRY: look for existing code before you write a function, a type or a component. Share one business rule, not two pieces of code that look alike by chance.
- Clean code: explicit names, single-responsibility functions, no dead code.
- Pick the simplest solution that meets the need. No abstraction or option for a future need.
- No infinite recursion or loop: every recursion has a base case and a maximum depth, every retry a maximum number of attempts. A hook, a React effect or a webhook must not trigger itself again.
- Libraries: use the latest stable, maintained version, and read the docs for that version instead of relying on memory. If an existing dependency is outdated, report it without updating it outside the task.
- No `any`, `@ts-ignore` or swallowed error to get a check to pass.
- Validate all external input on the server, and check permissions on every private route.

## Comments

Comments help the next agent understand the code without reading all of it. This deliberately differs from the usual "no comments" clean code rule.

- Put a short comment above every function, component, route and non-obvious type: what it does, plus any side effect, constraint or error that its signature does not show.
- Inside a function, comment only what is hard to follow: a business rule, a workaround, a deliberate choice. Do not narrate line by line.
- When you modify a file, keep its comments true: update or delete every comment that your change makes wrong, including in other files that describe the changed behavior. A wrong comment is a bug.
- Do not use comments for change history or commented-out code. Git keeps both.

## Tests and audits

Never weaken, disable or delete a test to get it to pass. After three failures of the same approach, stop and explain what is blocking you.

### On every task: unit tests

- All added or changed logic has tests, error cases included.
- A fixed bug has a test that failed before the fix.
- Do not test the framework or a simple text or style change.

### Before every commit: quick checks

Type check, lint, unit tests, translation keys and a secret scan of the diff. A failure blocks the commit. Never bypass the hooks (`--no-verify`).

### Checks done with a skill

- On every interface change, before you commit: `responsive-check`.
- Before every merge: `merge-audit`. A vulnerability or a regression blocks the merge.
- When a check needs an account: `test-user`. Local or staging only, and always deleted afterwards.
- For a bug whose cause is not obvious: `diagnosing-bugs`. The rules of this file win over it, such as the stop after three failures and the test for every fixed bug.

## Git

- Never change an existing commit: no `commit --amend`, `rebase`, `reset` over commits, squash or `push --force`.
- To correct a commit, make a new one. To undo it, use `git revert`.
- One commit is one logical change, in Conventional Commits format (`feat:`, `fix:`, etc.).
- Commit and push only when asked. Never merge without approval.

## End of task

Run the quick checks, even without a commit. Say what changed, what you checked and what you could not check.

## Reply style

@caveman.md
