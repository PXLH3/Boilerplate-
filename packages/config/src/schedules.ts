/**
 * When the jobs of `cron.ts` run, in UTC. This file is in this package because
 * `cloudflare.config.ts` reads it too: `cf dev` refuses to serve the files of the app that it imports.
 */
export const schedules = {
  /** Just after midnight, when the day before is over. */
  daily: "5 0 * * *",
  alerts: "*/10 * * * *",
} as const;
