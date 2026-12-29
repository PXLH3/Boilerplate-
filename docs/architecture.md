# Architecture

How the parts fit together. Each module has its own page, listed in [`generated/modules.md`](./generated/modules.md). The rules to follow are in [`CLAUDE.md`](../CLAUDE.md), and the API contract is in [`generated/openapi.json`](./generated/openapi.json).

## Two Workers

- **`apps/web`** serves the public site. Every page is static HTML built by Astro, without a database.
- **`apps/app`** serves the dashboard as static files, and runs the Hono API for `/api/*`, the [regular jobs and the Workflows](./modules/jobs.md). See [what every route shares](./modules/api.md).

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
| Pages about its own modules                                           | `docs/modules/saas`                                      |

Names that the boilerplate could take later carry a prefix: `saas_` for a table or a text, `saas.` for an error code. The migrations of a SaaS have their own numbers and their own tracking table, `saas_migrations`, and run after the common ones.
