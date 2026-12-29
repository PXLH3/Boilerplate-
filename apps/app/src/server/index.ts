import { app } from "./app.ts";
import { handleScheduled } from "./cron.ts";

/** Cloudflare finds the Workflows among the exports of this file. */
export * from "../saas/workflows.ts";
export * from "./workflows/backup.ts";

/**
 * Entry point of the Worker: the API and the daily job. Static files are served before it.
 * The explicit type is needed: `Env` is inferred from `cloudflare.config.ts`, which imports this file.
 */
const worker: ExportedHandler<Env> = {
  fetch: app.fetch,
  scheduled: handleScheduled,
};

export default worker;
