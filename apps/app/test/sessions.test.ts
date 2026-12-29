import { session } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { Browser, createUser, db, password, readError } from "./helpers.ts";

const path = "/api/account/sessions";

interface Device {
  id: string;
  userAgent: string | null;
  isCurrent: boolean;
  isSupport: boolean;
}

/** Signs in again from another device. */
async function signInFrom(email: string, userAgent: string): Promise<Browser> {
  const browser = new Browser();
  const response = await browser.send("POST", "/api/auth/sign-in/email", {
    body: { email, password },
    headers: { "user-agent": userAgent },
  });
  expect(response.status).toBe(200);
  return browser;
}

it("lists the open devices without their token, and signs out the chosen one at once", async () => {
  const { browser, email } = await createUser();
  const phone = await signInFrom(email, "Phone");
  await signInFrom(email, "Tablet");

  const response = await browser.send("GET", path);
  const text = await response.text();
  const devices = JSON.parse(text) as Device[];
  expect(devices).toHaveLength(3);
  expect(devices.map(({ isCurrent }) => isCurrent)).toEqual([true, false, false]);
  const rows = await db
    .select()
    .from(session)
    .where(eq(session.id, devices[0]?.id ?? ""));
  expect(text).not.toContain(rows[0]?.token ?? "missing");

  const lost = devices.find(({ userAgent }) => userAgent === "Phone");
  await browser.ok("DELETE", `${path}/${lost?.id}`);
  expect((await phone.send("GET", "/api/account")).status).toBe(401);
  expect((await browser.ok<Device[]>("GET", path)).map(({ userAgent }) => userAgent)).toContain(
    "Tablet",
  );
});

it("hides an expired session", async () => {
  const { browser, email } = await createUser();
  await signInFrom(email, "Old");
  await db
    .update(session)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(session.userAgent, "Old"));
  expect(await browser.ok<Device[]>("GET", path)).toHaveLength(1);
});

it("refuses the session of someone else, and a visitor", async () => {
  const owner = await createUser();
  const [device] = await owner.browser.ok<Device[]>("GET", path);
  const other = await createUser();
  const refused = await other.browser.send("DELETE", `${path}/${device?.id}`);
  expect(await readError(refused)).toEqual({ status: 404, code: "not_found" });
  expect((await owner.browser.send("GET", "/api/account")).status).toBe(200);
  expect((await new Browser().send("GET", path)).status).toBe(401);
});

it("shows the visit of an admin, who cannot sign out the devices", async () => {
  const admin = await createUser({ admin: true });
  const customer = await createUser();
  await admin.browser.ok("POST", `/api/admin/customers/${customer.id}/impersonate`);
  const devices = await customer.browser.ok<Device[]>("GET", path);
  expect(devices.map(({ isSupport }) => isSupport)).toEqual([false, true]);

  const refused = await admin.browser.send("DELETE", `${path}/${devices[0]?.id}`);
  expect(await readError(refused)).toEqual({ status: 403, code: "impersonation.forbidden" });
  // The customer can end the visit.
  await customer.browser.ok("DELETE", `${path}/${devices[1]?.id}`);
  expect((await admin.browser.send("GET", "/api/account")).status).toBe(401);
});
