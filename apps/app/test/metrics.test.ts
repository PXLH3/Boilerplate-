import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { activationAction } from "@repo/config/activation";
import { site } from "@repo/config/site";
import {
  activation,
  freeAccess,
  kpiDaily,
  organization,
  subscription,
  user,
} from "@repo/db/schema";
import { describe, expect, it } from "vitest";
import { handleScheduled } from "../src/server/cron.ts";
import { computeKpis } from "../src/server/lib/metrics.ts";
import { db, paidPlan } from "./helpers.ts";

const now = new Date("2027-03-15T00:05:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

/** Adds an account with its personal organization, and what each KPI needs. */
async function addCustomer(
  id: string,
  createdAt: Date,
  options: { activated?: boolean; subscription?: Partial<typeof subscription.$inferInsert> } = {},
) {
  const organizationId = `personal-${id}`;
  await db.insert(user).values({ id, name: id, email: `${id}@example.com`, createdAt });
  await db.insert(organization).values({ id: organizationId, slug: id, name: id, createdAt });
  if (options.activated) {
    await db.insert(activation).values({ organizationId, action: activationAction });
  }
  if (options.subscription) {
    await db.insert(subscription).values({
      id: `sub-${id}`,
      organizationId,
      planId: paidPlan,
      status: "active",
      interval: "month",
      amount: 1900,
      currency: site.currency,
      currentPeriodEnd: now,
      cancelAtPeriodEnd: false,
      startedAt: createdAt,
      ...options.subscription,
    });
  }
}

describe("KPIs", () => {
  it("follows the documented formulas, and saves one row per day", async () => {
    await expect(computeKpis(db, now)).resolves.toMatchObject({
      churnRate: null,
      activationRate: null,
    });

    await addCustomer("monthly", daysAgo(60), { subscription: {} });
    await addCustomer("yearly", daysAgo(0.5), {
      activated: true,
      subscription: { interval: "year", amount: 19000 },
    });
    await addCustomer("trial", daysAgo(10), { subscription: { status: "trialing" } });
    await addCustomer("canceled", daysAgo(90), {
      subscription: { status: "canceled", endedAt: daysAgo(0.5) },
    });
    await addCustomer("abandoned", daysAgo(5), {
      subscription: { status: "incomplete_expired", endedAt: daysAgo(4) },
    });
    await db.insert(freeAccess).values({
      organizationId: "personal-trial",
      planId: paidPlan,
      reason: "test",
      endsAt: daysAgo(-10),
      grantedBy: "admin",
    });

    expect(await computeKpis(db, now)).toEqual({
      // 1900 + 19000 / 12 = 3483.33. The trial and the free access bring nothing.
      mrr: 3483,
      subscribers: 2,
      canceled: 1,
      // "monthly" and "canceled" were running 30 days ago, and one of them left.
      churnRate: 0.5,
      signups: 3,
      activated: 1,
      activationRate: 1 / 3,
    });

    const controller = createScheduledController({ scheduledTime: now });
    await handleScheduled(controller, env);
    await handleScheduled(controller, env);
    expect(await db.select().from(kpiDaily)).toMatchObject([
      { date: "2027-03-14", mrr: 3483, subscribers: 2, canceled: 1, signups: 1, activated: 1 },
    ]);
  });
});
