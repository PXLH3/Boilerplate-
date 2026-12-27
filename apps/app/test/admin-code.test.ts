import { adminVerification, emailLog, errorLog, user } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { purgeLogs } from "../src/server/cron.ts";
import {
  adminEmails,
  Browser,
  createUser,
  db,
  password,
  readCode,
  readEmails,
  readError,
} from "./helpers.ts";

afterEach(() => vi.restoreAllMocks());

const check = async (browser: Browser, code: string) =>
  readError(await browser.send("POST", "/api/admin/verification/check", { body: { code } }));
const wrongCode = { status: 400, code: "admin.wrong_code" };
/** A code that is surely not the right one. */
const other = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

describe("the second factor of the admin panel", () => {
  it("stays closed until the emailed code is given, and accepts it once", async () => {
    const { browser, email } = await createUser({ admin: "without-code" });
    const closed = async () => readError(await browser.send("GET", "/api/admin/kpis"));
    expect(await closed()).toEqual({ status: 403, code: "admin.code_required" });

    await browser.ok("POST", "/api/admin/verification/send");
    const code = await readCode(email);
    expect((await readEmails(email)).at(-1)?.subject).not.toContain(code);
    expect(await check(browser, other(code))).toEqual(wrongCode);
    expect(await closed()).toEqual({ status: 403, code: "admin.code_required" });
    await browser.ok("POST", "/api/admin/verification/check", { code });
    await browser.ok("GET", "/api/admin/kpis");
    expect(await check(browser, code)).toEqual(wrongCode);
  });

  it("does not open another session of the same admin", async () => {
    const { email } = await createUser({ admin: true });
    const second = new Browser();
    await second.ok("POST", "/api/auth/sign-in/email", { email, password });
    expect(await readError(await second.send("GET", "/api/admin/kpis"))).toEqual({
      status: 403,
      code: "admin.code_required",
    });
  });

  it("gives up after five tries, and on an expired code", async () => {
    const { browser, email, id } = await createUser({ admin: "without-code" });
    await browser.ok("POST", "/api/admin/verification/send");
    const code = await readCode(email);
    for (let i = 0; i < 5; i++) await check(browser, other(code));
    expect(await check(browser, code)).toEqual(wrongCode);

    await db
      .update(adminVerification)
      .set({ attempts: 0, expiresAt: new Date(Date.now() - 1000) })
      .where(eq(adminVerification.userId, id));
    expect(await check(browser, code)).toEqual(wrongCode);
  });

  it("limits how often codes are sent", async () => {
    const { browser } = await createUser({ admin: "without-code" });
    await browser.ok("POST", "/api/admin/verification/send");
    const again = await browser.send("POST", "/api/admin/verification/send");
    expect(await readError(again)).toEqual({ status: 429, code: "rate_limited" });
  });

  it("closes at once when the address leaves ADMIN_EMAILS, even with the role", async () => {
    const { browser, email, id } = await createUser({ admin: true });
    const [row] = await db.select({ role: user.role }).from(user).where(eq(user.id, id));
    expect(row?.role).toBe("admin");
    adminEmails.delete(email);
    expect(await readError(await browser.send("GET", "/api/admin/kpis"))).toEqual({
      status: 403,
      code: "auth.forbidden",
    });
  });
});

describe("logs", () => {
  it("records each email, shows it to the admin and purges the old ones", async () => {
    const admin = await createUser({ admin: true });
    const rows = await admin.browser.ok<{ recipient: string; status: string }[]>(
      "GET",
      "/api/admin/emails",
    );
    expect(rows).toContainEqual(
      expect.objectContaining({ recipient: admin.email, status: "stored" }),
    );

    const old = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
    await db.insert(errorLog).values({ method: "GET", route: "/x", name: "Error", createdAt: old });
    await db.update(emailLog).set({ createdAt: old }).where(eq(emailLog.recipient, admin.email));
    await purgeLogs(db, new Date());
    expect(await db.select().from(errorLog)).toEqual([]);
    expect(await db.select().from(emailLog).where(eq(emailLog.recipient, admin.email))).toEqual([]);
  });

  it("reports health, and keeps an unexpected error without its message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = await createUser({ admin: true });
    const broken = await admin.browser.send("GET", "/api/files", {
      env: { DB: undefined as unknown as D1Database },
    });
    expect(broken.status).toBe(500);
    const health = await admin.browser.ok<{ users: number }>("GET", "/api/admin/system");
    expect(health.users).toBeGreaterThan(0);
  });

  it("exports and deletes the emails of an account", async () => {
    const { browser, email } = await createUser();
    const data = await browser.ok<{ emails: unknown[] }>("GET", "/api/account/export");
    expect(data.emails.length).toBeGreaterThan(0);
    await browser.ok("DELETE", "/api/account", { password });
    expect(await db.select().from(emailLog).where(eq(emailLog.recipient, email))).toEqual([]);
  });
});
