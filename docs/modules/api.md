---

summary: What every route shares: contract, input checks, error codes, rate limits and typed client.
code: apps/app/src/server/app.ts, apps/app/src/server/index.ts, apps/app/src/server/lib/router.ts, apps/app/src/server/lib/errors.ts, apps/app/src/server/lib/hash.ts, apps/app/src/server/middleware/rate-limit.ts, apps/app/cloudflare.config.ts, apps/app/src/client/lib/api.ts, apps/app/src/client/lib/errors.ts
---

# API foundations

1. `app.ts` adds the security headers, opens the database, refuses cross-site requests and applies the rate limit by IP address: 120 requests per minute, and 10 for the writes under `/api/auth` and the newsletter.
2. Middlewares of the route read the session, the active organization and the role.
3. Zod validates the input. Business code runs with the `organizationId` of the session.
4. An `ApiError` becomes a stable code, translated by the front end in `client/lib/errors.ts`. Any other error is logged and answered as `internal`.

`AppType` gives the types of the routes to the front end, so a changed route breaks the type check of the pages that use it.

## Use it

Create a router with `createRouter()`, describe each route with `createRoute`, and answer `not_found` when the module is off. Add a new error code to `lib/errors.ts` and its message to `client/lib/errors.ts`: the code does not compile without both. Then run `pnpm openapi`.

## Settings

- The rate limits are in `cloudflare.config.ts`. Cloudflare counts them in each of its locations, so they are not exact.
