import { commerce } from "@repo/config/commerce";
import { features } from "@repo/config/features";
import { errorLog, freeClaim, user } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { purgeFreeClaims } from "../src/server/lib/free-use.ts";
import {
  type Browser,
  createUser,
  db,
  join,
  offerPlan,
  paidPlan,
  password,
  readError,
  type TestUser,
  upload,
} from "./helpers.ts";
import { mockStripe } from "./stripe.ts";

const { trialDays, freeOrganizationsPerMonth } = commerce;
const daysLater = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

afterEach(() => {
  Object.assign(commerce, { trialDays, freeOrganizationsPerMonth });
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Uploads a file, which the free plan allows, and returns the refusal if there is one. */
async function getRefusal({ browser }: { browser: Browser }): Promise<unknown> {
  const response = await upload(browser);
  if (response.ok) return null;
  const { status, code } = await readError(response);
  expect(status).toBe(403);
  return code;
}

/** Makes a person use the browser of another one, without the session of that one. */
function shareBrowser(from: TestUser, to: TestUser): void {
  const cookie = from.browser.cookies.get("free_use");
  if (cookie) to.browser.cookies.set("free_use", cookie);
}

/** Creates one more organization for a user and opens it. */
async function addOrganization({ browser }: TestUser): Promise<string> {
  const slug = `team-${crypto.randomUUID()}`;
  const { id } = await browser.ok<{ id: string }>("POST", "/api/auth/organization/create", {
    name: "Second",
    slug,
  });
  await browser.ok("POST", "/api/auth/organization/set-active", { organizationId: id });
  return id;
}

/** Tells how many organizations use the free plan this month. */
const countPlaces = async () =>
  (await db.select().from(freeClaim)).filter(
    ({ month }) => month === new Date().toISOString().slice(0, 7),
  ).length;

describe.runIf(features.limitFreeUse)("free use, one per person", () => {
  it("serves the first account and refuses the second one of the same browser", async () => {
    const [first, second] = [await createUser(), await createUser()];
    expect(await getRefusal(first)).toBeNull();
    shareBrowser(first, second);
    expect(await getRefusal(second)).toBe("free.already_used");
    // The first one goes on, and the second one can still pay.
    expect(await getRefusal(first)).toBeNull();
    await offerPlan(second.organizationId);
    expect(await getRefusal(second)).toBeNull();
  });

  it("recognizes one mailbox behind several addresses", async () => {
    const name = `test-agent-${crypto.randomUUID()}`;
    expect(await getRefusal(await createUser({ email: `${name}@example.com` }))).toBeNull();
    const second = await createUser({ email: `${name}+2@example.com` });
    expect(await getRefusal(second)).toBe("free.already_used");
  });

  it("refuses an address that lasts a few minutes, until the user changes it", async () => {
    const person = await createUser();
    const setEmail = (email: string) =>
      db.update(user).set({ email }).where(eq(user.id, person.id));
    await setEmail(`test-agent-${crypto.randomUUID()}@yopmail.com`);
    expect(await getRefusal(person)).toBe("free.temporary_email");
    await setEmail(person.email);
    expect(await getRefusal(person)).toBeNull();
  });

  it("accepts three organizations from one network, then forgets it after 30 days", async () => {
    const people = [];
    for (let index = 0; index < 4; index++) people.push(await createUser());
    const [first, second, third, fourth] = people as [TestUser, TestUser, TestUser, TestUser];
    for (const { browser } of people) Object.assign(browser, { ip: first.browser.ip });
    for (const person of [first, second, third]) expect(await getRefusal(person)).toBeNull();
    expect(await getRefusal(fourth)).toBe("free.already_used");
    await purgeFreeClaims(db, daysLater(29));
    expect(await getRefusal(fourth)).toBe("free.already_used");
    await purgeFreeClaims(db, daysLater(31));
    expect(await getRefusal(fourth)).toBeNull();
  });

  it.runIf(features.teams)("counts all the organizations of a user as one", async () => {
    const person = await createUser();
    expect(await getRefusal(person)).toBeNull();
    // A new address and an empty browser do not make another person.
    const email = `test-agent-${crypto.randomUUID()}@example.com`;
    await db.update(user).set({ email }).where(eq(user.id, person.id));
    person.browser.cookies.delete("free_use");
    await addOrganization(person);
    expect(await getRefusal(person)).toBe("free.already_used");
  });

  it("gives nothing more to an account deleted and created again, for 30 days", async () => {
    const first = await createUser();
    expect(await getRefusal(first)).toBeNull();
    await first.browser.ok("DELETE", "/api/account", { password });
    const second = await createUser({ email: first.email });
    await purgeFreeClaims(db, new Date());
    await purgeFreeClaims(db, daysLater(29));
    expect(await getRefusal(second)).toBe("free.already_used");
    await purgeFreeClaims(db, daysLater(31));
    expect(await getRefusal(second)).toBeNull();
  });

  it("gives a single free use to two accounts that ask at the same time", async () => {
    const name = `test-agent-${crypto.randomUUID()}`;
    const people = [
      await createUser({ email: `${name}@example.com` }),
      await createUser({ email: `${name}+2@example.com` }),
    ];
    const refusals = await Promise.all(people.map(getRefusal));
    expect(refusals.toSorted()).toEqual(["free.already_used", null]);
  });

  it.runIf(features.teams)("does not take the browser of a member for the owner's", async () => {
    const [owner, guest] = [await createUser(), await createUser()];
    expect(await getRefusal(guest)).toBeNull();
    await join(owner, guest);
    await guest.browser.ok("POST", "/api/auth/organization/set-active", {
      organizationId: owner.organizationId,
    });
    expect(await getRefusal(guest)).toBeNull();
    expect(guest.browser.cookies.get("free_use")).toBe(guest.organizationId);
    // The owner used it through the guest: a second account of theirs gets nothing.
    const second = await createUser({ email: owner.email.replace("@", "+2@") });
    expect(await getRefusal(second)).toBe("free.already_used");
  });

  it("limits the free places of a month, and tells the admins once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const [first, second] = [await createUser(), await createUser()];
    const warnings = () => db.select().from(errorLog).where(eq(errorLog.route, "free-plan"));
    commerce.freeOrganizationsPerMonth = (await countPlaces()) + 1;
    expect(await getRefusal(first)).toBeNull();
    expect(await getRefusal(second)).toBe("free.sold_out");
    // The one that started keeps its place.
    expect(await getRefusal(first)).toBeNull();
    expect(await warnings()).toMatchObject([{ method: "LIMIT", name: "NoPlaceLeft" }]);

    // The next month, every place is free again.
    vi.useFakeTimers({ now: daysLater(32), toFake: ["Date"] });
    commerce.freeOrganizationsPerMonth = 1;
    const [third, fourth] = [await createUser(), await createUser()];
    expect(await getRefusal(third)).toBeNull();
    expect(await getRefusal(fourth)).toBe("free.sold_out");
  });

  it("gives the trial once per person", async () => {
    commerce.trialDays = 14;
    /** Opens a payment page and returns the trial sent to Stripe. */
    const readTrial = async ({ browser }: TestUser) => {
      const calls = mockStripe({
        "/v1/customers": { id: `cus_${crypto.randomUUID()}` },
        "/v1/prices": { data: [{ id: "price_1" }] },
        "/v1/checkout/sessions": { url: "https://checkout.stripe.com/x" },
      });
      await browser.ok("POST", "/api/billing/checkout", { planId: paidPlan, interval: "month" });
      const checkout = calls.find(({ path }) => path === "/v1/checkout/sessions");
      vi.restoreAllMocks();
      return new URLSearchParams(checkout?.body).get("subscription_data[trial_period_days]");
    };
    const [first, second] = [await createUser(), await createUser()];
    expect(await readTrial(first)).toBe("14");
    expect(await readTrial(first)).toBe("14");
    shareBrowser(first, second);
    expect(await readTrial(second)).toBeNull();
  });

  it("keeps no readable data, and exports what it knows", async () => {
    const person = await createUser();
    expect(await getRefusal(person)).toBeNull();
    const [claim] = await db
      .select()
      .from(freeClaim)
      .where(eq(freeClaim.organizationId, person.organizationId));
    const { userKey, emailKey, networkKey } = claim ?? {};
    for (const key of [userKey, emailKey, networkKey]) expect(key).toMatch(/^[0-9a-f]{64}$/);
    const { freeClaims } = await person.browser.ok<{ freeClaims: unknown }>(
      "GET",
      "/api/account/export",
    );
    expect(freeClaims).toEqual([
      { month: claim?.month, createdAt: claim?.createdAt.toISOString() },
    ]);
  });

  it("protects its cookie", async () => {
    const { browser } = await createUser();
    const secure = await upload(browser);
    expect(secure.headers.get("set-cookie")).toMatch(/HttpOnly.*SameSite=Lax/i);
    // Local pages use HTTP, where a browser would refuse a secure cookie.
    expect(secure.headers.get("set-cookie")).not.toContain("Secure");
  });
});

it.runIf(!features.limitFreeUse)("limits and remembers nothing when off", async () => {
  const name = `test-agent-${crypto.randomUUID()}`;
  const [first, second] = [
    await createUser({ email: `${name}@example.com` }),
    await createUser({ email: `${name}+2@example.com` }),
  ];
  commerce.freeOrganizationsPerMonth = 0;
  for (const person of [first, second]) {
    expect(await getRefusal(person)).toBeNull();
    expect(person.browser.cookies.has("free_use")).toBe(false);
  }
  expect(await db.select().from(freeClaim)).toEqual([]);
});
