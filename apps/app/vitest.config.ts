import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/** Runs the tests inside the Workers runtime, with local D1, R2 and rate limits. */
export default defineConfig(async () => {
  const migrations = await readD1Migrations("../../packages/db/migrations");
  const saasMigrations = await readD1Migrations("../../packages/db/saas/migrations");
  return {
    // Hides hundreds of warnings about the source maps that the Stripe package does not ship.
    logLevel: "error" as const,
    plugins: [
      cloudflareTest({
        config: true,
        remoteBindings: false,
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            TEST_SAAS_MIGRATIONS: saasMigrations,
            BETTER_AUTH_SECRET: "test-only-secret-with-32-characters!!",
            STRIPE_SECRET_KEY: "stripe-test-key",
            STRIPE_WEBHOOK_SECRET: "stripe-test-webhook-secret",
            TURNSTILE_SECRET_KEY: "turnstile-test-key",
            ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
            ACCESS_AUD: "test-audience",
            ADMIN_EMAILS: "",
          },
        },
      }),
    ],
    test: { setupFiles: ["./test/setup.ts"] },
  };
});
