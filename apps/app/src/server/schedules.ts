/** When the jobs of `cron.ts` run, in UTC. Read by `cloudflare.config.ts` too. */
export const schedules = {
  /** Just after midnight, when the day before is over. */
  daily: "5 0 * * *",
  alerts: "*/10 * * * *",
} as const;
