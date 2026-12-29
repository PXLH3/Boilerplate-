import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// The tests never call Have I Been Pwned: by default, no password has leaked.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) =>
  String(input).startsWith("https://api.pwnedpasswords.com/")
    ? new Response("")
    : realFetch(input, init);

// Only applies the migrations that are missing, so it can run before each test file.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
await applyD1Migrations(env.DB, env.TEST_SAAS_MIGRATIONS, "saas_migrations");
