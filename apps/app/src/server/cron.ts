import { createDatabase } from "@repo/db";
import { saveDailyKpis } from "./lib/metrics.ts";

/** Daily job: saves the KPIs of the day before. */
export async function handleScheduled(controller: ScheduledController, env: Env): Promise<void> {
  await saveDailyKpis(createDatabase(env.DB), new Date(controller.scheduledTime));
}
