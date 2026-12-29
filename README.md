# SaaS Boilerplate for Cloudflare

A boilerplate to launch SaaS and micro-SaaS products entirely on Cloudflare, with an AI agent managing the infrastructure through **a single MCP server**.

It includes a public site, sign-in, organizations, payments, file storage, support tickets, transactional emails and an admin panel, in English and French.

> **Status.** Everything runs in local, where the automated tests also run. No deployment to a real Cloudflare or Stripe account has been made yet: check staging carefully the first time.

## Stack

| Need                      | Choice                                                                      |
| ------------------------- | --------------------------------------------------------------------------- |
| Public site and blog      | Astro, built for SEO                                                        |
| Dashboard                 | React, Vite, Tailwind, components in the shadcn/ui style                    |
| Admin panel               | KPIs, customers, payments, tickets, emails, A/B tests, health and audit log |
| API                       | Hono on Cloudflare Workers                                                  |
| Database                  | Cloudflare D1 with Drizzle                                                  |
| File storage              | Cloudflare R2                                                               |
| Sign-in and organizations | Better Auth                                                                 |
| Emails                    | Cloudflare Email Service (beta)                                             |
| Long jobs                 | Cloudflare Workflows, in the code of each SaaS                              |
| Check of images           | Cloudflare Workers AI, off by default                                       |
| Languages                 | English and French, with Paraglide                                          |
| Payments                  | Stripe                                                                      |
| Protection                | Cloudflare CDN, WAF, Turnstile and Access                                   |

It is designed for both consumer and business products. Every user gets a personal organization, and teams can be shown or hidden for each SaaS.

## Structure

```
apps/web          Public site
apps/app          Dashboard, API and admin panel
packages/config   Name, domain, plans and features
packages/db       Database schema and migrations
packages/i18n     English and French texts
packages/ui       Shared components
*/saas            Code, tables, texts and home page of one SaaS only
docs/             Architecture, page of each module and generated API contract
scripts/          Setup of a new SaaS
```

[`docs/architecture.md`](./docs/architecture.md) explains how the parts fit together, [`docs/generated/modules.md`](./docs/generated/modules.md) lists the page of each module, and [`docs/update-a-saas.md`](./docs/update-a-saas.md) how a SaaS receives a new version. [`docs/restore.md`](./docs/restore.md) tells what to do after an accident.

## Run it in local

You need Node.js 26, the version in `.node-version`, and pnpm 12. No Cloudflare or Stripe account is needed.

```sh
pnpm install
cp apps/app/.dev.vars.example apps/app/.dev.vars
```

Set `BETTER_AUTH_SECRET` in `apps/app/.dev.vars` to the result of `openssl rand -base64 32`, then run `pnpm dev`.

- Public site: http://localhost:4321
- App: http://localhost:5173

**Emails** are never sent outside production. They are stored in the R2 bucket, under `outbox/`. To confirm a signup, open the latest message in the local explorer that `pnpm dev` prints, and follow its link.

**The admin panel** is at `/admin`. Put your address in `ADMIN_EMAILS` in `apps/app/.dev.vars`, restart, then sign in again with that confirmed account. The panel asks for a code sent by email: in local, read it in the stored emails like the confirmation link.

**Selling.** `packages/config/src/commerce.ts` sets the tax mode, the trial, the products and the shipping. `features.ts` turns on one-time purchases, shipping, the newsletter, the cookie banner, Google sign-in and the check of uploaded images. In Stripe:

- create every price with `tax_behavior=inclusive`, with the lookup keys `pro_month`, `pro_year`, `lifetime` and `merch`;
- send the webhook the events listed in [Go live](#go-live);
- with `automaticTax`, turn on Stripe Tax and register each country where you owe tax;
- with `seller: "stripe"`, turn on Managed Payments and give each product an eligible tax code.

[`docs/french-invoices.md`](./docs/french-invoices.md) compares both sellers, and sums up the French electronic invoices.

Fill `site.legal` in `packages/config` before going live.

### Commands

| Command                                 | Use                                                             |
| --------------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                              | Runs both apps and applies the local migrations                 |
| `pnpm check`                            | Lint, translations, types, tests, API contract and module pages |
| `pnpm test:modules`                     | Tests with every module on, then off                            |
| `pnpm common:check`                     | In a SaaS, refuses a change of the common code                  |
| `pnpm format`                           | Formats the code and fixes what can be                          |
| `pnpm openapi`                          | Regenerates `docs/generated/openapi.json`                       |
| `pnpm docs:modules`                     | Regenerates `docs/generated/modules.md`                         |
| `pnpm --filter @repo/db generate`       | Writes a migration after a schema change                        |
| `pnpm --filter @repo/db generate:saas`  | The same, for the tables of one SaaS                            |
| `pnpm --filter @repo/app auth:generate` | Regenerates the sign-in tables                                  |

The quick checks run before every commit. CI runs them again, with Lighthouse and `pnpm audit`.

## Start a new SaaS

First create its repository, linked to this one: [Create and update a SaaS](./docs/update-a-saas.md). Then:

1. Set its identity, which asks for a name, a slug and a domain, then update the API contract:

   ```sh
   pnpm new-saas
   pnpm openapi
   ```

2. Set the plans, the features and the activation action in `packages/config/src`.
3. Write your home page in `apps/web/src/saas/Home.astro`, and replace the first blog post, the colors of `packages/ui/src/saas/theme.css` and the images of `apps/web/public` and `apps/app/public/icons`.
4. **Complete the privacy policy and the terms**, and have them checked. The ones provided are placeholders. Write yours in `packages/i18n/saas`, with the keys of `packages/i18n/messages` that start with `privacy_` and `terms_`, then set `site.legal.reviewed`.
5. Replace the files card of the dashboard, in `apps/app/src/saas/client/dashboard.tsx`, with your own feature.

Everything else that is yours has its place too: see [Common code and SaaS code](./docs/architecture.md#common-code-and-saas-code).

## Go live

Do these steps for `staging`, then for `production`. Addresses are `staging.<domain>` and `app-staging.<domain>`, then `<domain>` and `app.<domain>`.

An agent can do the Cloudflare steps with the MCP server. It must ask you before it touches production, secrets or DNS.

1. **Domain.** Add it to your Cloudflare account. Enable Email Service on it for the sender address.
2. **Turnstile.** Create a widget for the app address. Put its site key in `packages/config/src/site.ts`. Without both keys, sign-in is refused.
3. **Access.** Create one self-hosted application that covers `/admin` and `/api/admin` on the app address, and allow only your email. Without it, the admin panel is refused.
4. **Stripe.** Use test mode for staging and live mode for production.
   - Create the prices described in **Selling** above, in the currency of `site.ts`: `pro_month` and `pro_year`, then one per product that you sell once.
   - Enable the customer portal.
   - Create a webhook to `https://<app address>/api/webhooks/stripe` with all these events. A missing one is silent: a purchase without `checkout.session.completed` gives nothing to the buyer.
     - `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
     - `invoice.payment_failed`, `invoice.paid`, `invoice.voided`, `invoice.marked_uncollectible`
     - `checkout.session.completed`, `checkout.session.async_payment_succeeded`
     - `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`
   - Answer disputes in the Stripe dashboard. The admin panel shows them with their deadline, and a lost one takes back a plan bought for life. A disputed subscription keeps running until you cancel it in Stripe.
5. **Secrets.** Copy `apps/app/.dev.vars.example` to `apps/app/.dev.vars.staging` and fill in every value. Git ignores this file. Never reuse a secret between environments.
6. **First deployment**, from your computer, signed in with `pnpm cf auth login` in `apps/app`:

   ```sh
   pnpm provision staging
   pnpm --filter @repo/app run deploy --mode staging --secrets-file .dev.vars.staging
   pnpm --filter @repo/web run deploy --mode staging
   ```

7. **Your admin account.** Sign up, then run the `update` query above with the ID of the remote database and without `--local`.

### Next deployments

In the settings of the GitHub repository, add the variable `CLOUDFLARE_ACCOUNT_ID` and the secret `CLOUDFLARE_API_TOKEN`. Give the token only the rights to edit Workers, D1, R2 and the routes of the domain.

- **Staging** is deployed after each merge into `main`, once CI has passed.
- **Production** is deployed by hand: Actions, Deploy, Run workflow. Add required reviewers to the `production` environment to ask for an approval.

Both apply the pending migrations first, so a migration must keep working with the code that is still online.

## The MCP server

The server is declared in `.mcp.json`:

```json
{
  "mcpServers": {
    "cloudflare": {
      "type": "http",
      "url": "https://mcp.cloudflare.com/mcp"
    }
  }
}
```

The [Cloudflare API MCP server](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/) gives an agent access to the Cloudflare API, including Workers, D1, R2 and DNS. The first connection opens Cloudflare, where you sign in and choose the permissions to grant. Grant only what the agent needs.

Stripe is the one exception: payments are outside Cloudflare, so its account and keys are set up separately.

## Working with agents

- [`CLAUDE.md`](./CLAUDE.md): the rules agents follow for architecture, scope, comments, tests, security and Git.
- [`caveman.md`](./caveman.md): the short reply style agents use in chat.
- `.claude/skills/`: procedures that agents load only when they need them.
  - `responsive-check`, `merge-audit` and `test-user` belong to this repository.
  - `/grill-me` questions you before a new project or feature, with the help of `grilling`. `diagnosing-bugs` is a method for hard bugs. Both are unmodified copies from [mattpocock/skills](https://github.com/mattpocock/skills) at commit `688f28b`, under the MIT license.
- `.claude/hooks/`: hooks that block forced pushes and skipped checks, ask before touching secrets or production, refuse a change of the common code in a SaaS, and regenerate the API contract when a route changes.

Code, comments and docs in this repository are written in English. Only the product texts are translated.
