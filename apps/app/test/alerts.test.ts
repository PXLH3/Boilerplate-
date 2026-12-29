import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { schedules } from "@repo/config/schedules";
import { alert, errorLog, stripeEvent } from "@repo/db/schema";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleScheduled } from "../src/server/cron.ts";
import { sendAlerts } from "../src/server/lib/alerts.ts";
import { ReportedWorkflow } from "../src/server/lib/workflow.ts";
import { createUser, db, readEmails } from "./helpers.ts";

const minuteMs = 60 * 1000;
const start = new Date();
const after = (minutes: number) => new Date(start.getTime() + minutes * minuteMs);
const address = () => `test-agent-${crypto.randomUUID()}@example.com`;

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.batch([db.delete(alert), db.delete(errorLog), db.delete(stripeEvent)]);
});
afterEach(() => vi.restoreAllMocks());

const fail = (minutes: number, route = "/api/files/:id") =>
  db
    .insert(errorLog)
    .values({ method: "GET", route, name: "TypeError", createdAt: after(minutes) });

it("groups the errors and the failed payments in one email", async () => {
  const admin = address();
  await fail(0);
  await fail(0);
  const failed = { type: "invoice.paid", status: "failed" as const, error: "secret of a customer" };
  await db.insert(stripeEvent).values({ id: "evt_alert", ...failed, updatedAt: start });
  await sendAlerts({ ...env, ADMIN_EMAILS: admin }, db, after(1));

  const [email] = await readEmails(admin);
  expect(email?.subject).toContain("3");
  expect(email?.text).toContain("2 × GET /api/files/:id: TypeError");
  expect(email?.text).toContain("1 × Stripe invoice.paid");
  expect(email?.text).not.toContain("secret");
});

it("waits an hour between two alerts, and forgets nothing meanwhile", async () => {
  const admin = address();
  const run = (minutes: number) => sendAlerts({ ...env, ADMIN_EMAILS: admin }, db, after(minutes));
  await run(0);
  expect(await readEmails(admin)).toEqual([]);
  await fail(1, "/first");
  await run(10);
  await fail(12, "/second");
  await run(20);
  await run(60);
  expect(await readEmails(admin)).toHaveLength(1);
  await run(70);
  await run(140);
  const emails = await readEmails(admin);
  expect(emails).toHaveLength(2);
  expect(emails[1]?.text).toContain("/second");
  expect(emails[1]?.text).not.toContain("/first");
});

it("writes to every admin in the language of their account", async () => {
  const { email } = await createUser({ locale: "fr" });
  const other = address();
  await fail(0);
  await sendAlerts({ ...env, ADMIN_EMAILS: `${email.toUpperCase()}, ${other}` }, db, after(1));
  expect((await readEmails(email)).at(-1)?.subject).toContain("problème");
  expect((await readEmails(other)).at(-1)?.subject).toContain("problems to look at");
});

it("tries again when the email did not leave, and does nothing without an admin", async () => {
  const admin = address();
  await fail(0);
  await sendAlerts({ ...env, ADMIN_EMAILS: "" }, db, after(1));
  const FILES = { put: () => Promise.reject(new Error("Down")) } as unknown as R2Bucket;
  await expect(sendAlerts({ ...env, ADMIN_EMAILS: admin, FILES }, db, after(1))).rejects.toThrow();
  await sendAlerts({ ...env, ADMIN_EMAILS: admin }, db, after(2));
  expect(await readEmails(admin)).toHaveLength(1);
});

it("reports a scheduled job that fails, and still runs the others", async () => {
  const controller = createScheduledController({ scheduledTime: start, cron: schedules.daily });
  const old = after(-31 * 24 * 60);
  await db.insert(errorLog).values({ method: "GET", route: "/old", name: "Error", createdAt: old });
  const broken = {
    prepare: (query: string) => {
      if (query.includes("kpi_daily")) throw new RangeError("Broken");
      return env.DB.prepare(query);
    },
    batch: env.DB.batch.bind(env.DB),
  } as unknown as D1Database;
  await handleScheduled(controller, { ...env, DB: broken });
  expect(await db.select().from(errorLog)).toMatchObject([
    { method: "CRON", route: "saveDailyKpis" },
  ]);
});

it("reports a Workflow that fails, then lets it fail", async () => {
  class Broken extends ReportedWorkflow {
    override async work() {
      throw new RangeError("Broken");
    }
  }
  const event = { payload: {}, timestamp: start, instanceId: "1", workflowName: "acme-broken" };
  const step = { do: (_name: string, job: () => Promise<unknown>) => job() };
  const run = Broken.prototype.run.call(
    { env, ctx: createExecutionContext(), work: Broken.prototype.work } as unknown as Broken,
    event,
    step as unknown as Parameters<Broken["run"]>[1],
  );
  await expect(run).rejects.toThrow("Broken");
  expect(await db.select().from(errorLog)).toMatchObject([
    { method: "WORKFLOW", route: "acme-broken", name: "RangeError" },
  ]);
});
