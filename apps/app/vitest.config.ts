import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { saasWorkflows } from "./src/saas/workflow-settings.ts";
import { getWorkflowName } from "./workflows.config.ts";

/**
 * Runs the tests inside the Workers runtime, with local D1, R2 and rate limits. `--mode modules-on`
 * and `--mode modules-off` replace `features.ts`, to test every module turned on, then off.
 */
export default defineConfig(async ({ mode }) => {
  const isModuleRun = mode === "modules-on" || mode === "modules-off";
  const migrations = await readD1Migrations("../../packages/db/migrations");
  const saasMigrations = await readD1Migrations("../../packages/db/saas/migrations");
  return {
    // Hides hundreds of warnings about the source maps that the Stripe package does not ship.
    logLevel: "error" as const,
    ...(isModuleRun && {
      resolve: {
        alias: {
          "@repo/config/features": fileURLToPath(new URL(`./test/${mode}.ts`, import.meta.url)),
        },
      },
    }),
    plugins: [
      cloudflareTest({
        config: true,
        remoteBindings: false,
        miniflare: {
          // Gives each Workflow of the SaaS to `introspectWorkflow`, in `env` under its class name.
          workflows: Object.fromEntries(
            Object.entries(saasWorkflows).map(([className, { name }]) => [
              className,
              { name: getWorkflowName(name, "local"), className },
            ]),
          ),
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
            GOOGLE_CLIENT_ID: "google-test-id",
            GOOGLE_CLIENT_SECRET: "google-test-secret",
          },
        },
      }),
    ],
    test: { setupFiles: ["./test/setup.ts"] },
  };
});
