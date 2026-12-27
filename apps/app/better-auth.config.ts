import { createAuth } from "./src/server/lib/auth.ts";

/**
 * Read only by `pnpm auth:generate`, which writes `packages/db/src/schema/auth.ts`.
 * The schema depends on the plugins and fields of `createAuth`, never on these empty values.
 */
export const auth = createAuth({
  env: {
    ENVIRONMENT: "local",
    BETTER_AUTH_SECRET: "schema-generation-only-not-a-real-secret",
  } as Env,
  db: {} as never,
  waitUntil: () => {},
});
