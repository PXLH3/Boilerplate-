import { getUrls } from "@repo/config/site";
import { experimentVisitor } from "@repo/db/schema";
import { describe, expect, it } from "vitest";
import { conclude, sampleSize } from "../src/server/lib/ab.ts";
import { Browser, createUser, db, readError } from "./helpers.ts";

const challenger = { title: "New title", subtitle: "New subtitle", cta: "Go" };
const test = { name: "Title", locale: "en", baseRate: 0.05, challengers: [challenger] };

/** A visitor of the public site. */
const visit = (browser: Browser, method: string, path: string, headers = {}) =>
  browser.send(method, path, {
    headers: { origin: getUrls("local").web, "user-agent": "Mozilla/5.0", ...headers },
  });
const home = "/api/experiments/home?locale=en";
const click = "/api/experiments/home/click?locale=en";

describe("statistics", () => {
  it("names no winner before the sample, then only a sure one", () => {
    const target = sampleSize(0.05, 2);
    expect(target).toBeGreaterThan(7000);
    expect(sampleSize(0.05, 4)).toBeGreaterThan(target);
    const a = { views: target, clicks: Math.round(target * 0.05) };
    expect(conclude([a, { views: 10, clicks: 9 }], target).state).toBe("waiting");
    const b = { views: target, clicks: Math.round(target * 0.08) };
    expect(conclude([a, b], target)).toEqual({ state: "better", version: 1 });
    expect(conclude([a, a], target)).toEqual({ state: "keep" });
  });
});

describe("A/B test of the home page", () => {
  it("shows a version, counts a visitor once, then keeps only the totals", async () => {
    const admin = await createUser({ admin: true });
    const visitor = new Browser();
    const before = await (await visit(visitor, "GET", home)).json();
    expect(before).toEqual({ test: null });

    await admin.browser.ok("POST", "/api/admin/experiments", test);
    expect(
      await readError(await admin.browser.send("POST", "/api/admin/experiments", { body: test })),
    ).toEqual({ status: 409, code: "experiment.already_running" });

    const first = await visit(visitor, "GET", home);
    expect(first.headers.get("access-control-allow-origin")).toBe(getUrls("local").web);
    expect(first.headers.getSetCookie()).toEqual([]);
    const shown = await first.json();
    expect(await (await visit(visitor, "GET", home)).json()).toEqual(shown);
    await visit(visitor, "POST", click);
    await visit(visitor, "POST", click);
    await visit(new Browser(), "GET", home, { "user-agent": "Googlebot" });

    type List = { tests: { id: string; versions: { views: number; clicks: number }[] }[] };
    const total = (list: List, key: "views" | "clicks") =>
      list.tests[0]?.versions.reduce((all, version) => all + version[key], 0);
    const running = await admin.browser.ok<List>("GET", "/api/admin/experiments");
    expect([total(running, "views"), total(running, "clicks")]).toEqual([1, 1]);

    await admin.browser.ok("POST", `/api/admin/experiments/${running.tests[0]?.id}/stop`);
    expect(await db.select().from(experimentVisitor)).toEqual([]);
    const stopped = await admin.browser.ok<List>("GET", "/api/admin/experiments");
    expect([total(stopped, "views"), total(stopped, "clicks")]).toEqual([1, 1]);
  });

  it("answers only to the public site", async () => {
    const response = await visit(new Browser(), "GET", home, {
      origin: "https://elsewhere.example",
    });
    expect(response.status).toBe(403);
  });
});
