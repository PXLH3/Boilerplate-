import { jurisdiction } from "@repo/config/commerce";
import { schedules } from "@repo/config/schedules";
import { getEnvironment, getUrls, site } from "@repo/config/site";
import { bindings, defineConfig, triggers } from "cf/config";
import { saasBindings } from "./src/saas/bindings.ts";
import * as entrypoint from "./src/server/index.ts" with { type: "cf-worker" };
import { declareWorkflows } from "./workflows.config.ts";

/** Also used by the `db:migrate:local` script of `package.json`. */
const localDatabaseId = "00000000-0000-4000-8000-000000000000";

/** Worker of the dashboard, the API and the admin panel. `--mode` selects the environment. */
export default defineConfig(({ mode }) => {
  const environment = getEnvironment(mode);
  const isLocal = environment === "local";

  return {
    worker: {
      name: `${site.slug}-app-${environment}`,
      compatibilityDate: "2026-12-01",
      compatibilityFlags: ["nodejs_compat"],
      entrypoint,
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"],
      },
      domains: isLocal ? [] : [new URL(getUrls(environment).app).hostname],
      workersDev: false,
      // Without this, a preview URL would reach the admin panel without Cloudflare Access.
      previewUrls: false,
      // The backup and the restoration read and write each file: enough for 60,000 of them at once.
      limits: { subrequests: 200_000 },
      triggers: Object.values(schedules).map((schedule) => triggers.scheduled({ schedule })),
      exports: declareWorkflows(environment),
      observability: { enabled: true, issues: { enabled: true } },
      env: {
        ENVIRONMENT: bindings.text(environment),
        // `cf d1 migrations apply` only accepts a UUID, so the local database has a fixed one.
        DB: bindings.d1({
          name: `${site.slug}-${environment}`,
          ...(isLocal ? { id: localDatabaseId } : { jurisdiction }),
        }),
        FILES: bindings.r2({
          name: `${site.slug}-files-${environment}`,
          ...(!isLocal && { jurisdiction }),
        }),
        // Copies of `FILES` made each night, in the same region.
        BACKUPS: bindings.r2({
          name: `${site.slug}-backup-${environment}`,
          ...(!isLocal && { jurisdiction }),
        }),
        // Workers AI, called by `src/server/lib/ai.ts`. Free as long as nothing calls it. It has no
        // local version: declared there, it would ask for a Cloudflare account to start.
        ...(!isLocal && { AI: bindings.ai() }),
        EMAIL: bindings.sendEmail({ allowedSenderAddresses: [site.senderEmail] }),
        AUTH_RATE_LIMIT: bindings.rateLimit({
          namespace: "1001",
          simple: { limit: 10, period: 60 },
        }),
        API_RATE_LIMIT: bindings.rateLimit({
          namespace: "1002",
          simple: { limit: 120, period: 60 },
        }),
        BETTER_AUTH_SECRET: bindings.secret(),
        STRIPE_SECRET_KEY: bindings.secret(),
        STRIPE_WEBHOOK_SECRET: bindings.secret(),
        TURNSTILE_SECRET_KEY: bindings.secret(),
        ACCESS_TEAM_DOMAIN: bindings.secret(),
        ACCESS_AUD: bindings.secret(),
        // Addresses allowed in the admin panel, separated by commas.
        ADMIN_EMAILS: bindings.secret(),
        // Only read when `features.googleSignIn` is on. Set them to any value otherwise.
        GOOGLE_CLIENT_ID: bindings.secret(),
        GOOGLE_CLIENT_SECRET: bindings.secret(),
        ...saasBindings,
      },
    },
  };
});
