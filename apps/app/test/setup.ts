import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Only applies the migrations that are missing, so it can run before each test file.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
