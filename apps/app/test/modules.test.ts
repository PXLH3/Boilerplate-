import { features } from "@repo/config/features";
import { getUrls } from "@repo/config/site";
import { newsletterSubscriber } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Browser,
  createUser,
  db,
  lifetimeProduct,
  physicalProduct,
  readEmails,
  readError,
  readLink,
} from "./helpers.ts";
import { mockStripe } from "./stripe.ts";

// Each switch of `features.ts` is tested in the state it has. `pnpm test:modules` runs both.
afterEach(() => vi.restoreAllMocks());

const notFound = { status: 404, code: "not_found" };

/** Asks for the newsletter from the public site, as its form does. */
function subscribe(email: string) {
  const form = new FormData();
  form.set("email", email);
  form.set("locale", "en");
  return new Browser().send("POST", "/api/newsletter/subscribe", {
    form,
    headers: { origin: getUrls("local").web },
  });
}

/** Tries to buy a product, with a Stripe that accepts everything. */
async function purchase(productId?: string) {
  const { browser } = await createUser();
  const calls = mockStripe({
    "/v1/customers": { id: `cus_${crypto.randomUUID()}` },
    "/v1/prices": { data: [{ id: "price_1" }] },
    "/v1/checkout/sessions": { url: "https://checkout.stripe.com/x" },
  });
  const response = await browser.send("POST", "/api/billing/purchase", { body: { productId } });
  return { response, checkout: calls.find(({ path }) => path === "/v1/checkout/sessions")?.body };
}

describe("teams", () => {
  it.runIf(!features.teams)("refuses invitations and new organizations when off", async () => {
    const { browser } = await createUser();
    for (const path of ["invite-member", "create"]) {
      const response = await browser.send("POST", `/api/auth/organization/${path}`, {
        body: { email: "test-agent@example.com", role: "member", name: "Team", slug: "team" },
      });
      expect(await readError(response)).toEqual(notFound);
    }
  });
});

describe("one-time purchases", () => {
  it.runIf(features.oneTimePurchases && lifetimeProduct)(
    "opens a payment page when on",
    async () => {
      const { response, checkout } = await purchase(lifetimeProduct?.id);
      expect(response.status).toBe(200);
      expect(checkout).not.toContain("shipping_address_collection");
    },
  );

  it.runIf(!features.oneTimePurchases && lifetimeProduct)("sells nothing when off", async () => {
    const { response, checkout } = await purchase(lifetimeProduct?.id);
    expect(await readError(response)).toEqual(notFound);
    expect(checkout).toBeUndefined();
  });
});

describe("shipping", () => {
  it.runIf(features.oneTimePurchases && features.shipping && physicalProduct)(
    "asks for an address when on",
    async () => {
      const { response, checkout } = await purchase(physicalProduct?.id);
      expect(response.status).toBe(200);
      expect(checkout).toContain("shipping_address_collection");
    },
  );

  it.runIf(!features.shipping && physicalProduct)(
    "sells no physical product when off",
    async () => {
      const { response, checkout } = await purchase(physicalProduct?.id);
      expect(await readError(response)).toEqual(notFound);
      expect(checkout).toBeUndefined();
    },
  );
});

describe("newsletter", () => {
  it.runIf(features.newsletter)(
    "waits for a confirmation, then lets the person leave",
    async () => {
      const email = `test-agent-${crypto.randomUUID()}@example.com`;
      const read = () =>
        db.select().from(newsletterSubscriber).where(eq(newsletterSubscriber.email, email));
      expect((await subscribe(email)).status).toBe(200);
      expect((await subscribe(email)).status).toBe(200);
      expect(await readEmails(email)).toHaveLength(1);

      const confirm = await readLink(email);
      // Mail scanners open the links: that must confirm nothing.
      expect((await new Browser().send("GET", confirm)).status).toBe(200);
      expect(await read()).toMatchObject([{ confirmedAt: null }]);
      await new Browser().send("POST", confirm);
      expect((await read())[0]?.confirmedAt).toBeInstanceOf(Date);

      const leave = (await readEmails(email))
        .flatMap(({ text }) => text.match(/https?:\/\/\S+unsubscribe\S+/) ?? [])
        .at(0);
      await new Browser().send("POST", leave ?? "no link");
      expect(await read()).toEqual([]);
    },
  );

  it.runIf(!features.newsletter)("answers nothing when off", async () => {
    expect(await readError(await subscribe("test-agent@example.com"))).toEqual(notFound);
    expect(await db.select().from(newsletterSubscriber)).toEqual([]);
  });
});
