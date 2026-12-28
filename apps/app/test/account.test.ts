import { env } from "cloudflare:workers";
import { features } from "@repo/config/features";
import {
  file,
  invitation,
  member,
  organization,
  session,
  ticket,
  ticketMessage,
  user,
} from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createUser, db, join, password, readError, upload } from "./helpers.ts";
import { createCustomer, mockStripe } from "./stripe.ts";

afterEach(() => vi.restoreAllMocks());

describe("data export", () => {
  it("contains the data of the user, without any secret or any data of others", async () => {
    const person = await createUser();
    const other = await createUser();
    await upload(person.browser, "mine", "mine.txt");
    await upload(other.browser, "theirs", "theirs.txt");
    await person.browser.ok("POST", "/api/tickets", { subject: "Question", body: "My message" });
    const [open] = await db.select().from(session).where(eq(session.userId, person.id));

    const response = await person.browser.send("GET", "/api/account/export");
    const text = await response.text();
    expect(response.headers.get("content-disposition")).toContain("attachment");
    for (const expected of [person.email, "mine.txt", "Question", "My message"]) {
      expect(text).toContain(expected);
    }
    for (const secret of ["theirs.txt", other.email, open?.token ?? "no session", "password"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("account deletion", () => {
  it("refuses a wrong password", async () => {
    const { browser } = await createUser();
    const response = await browser.send("DELETE", "/api/account", { body: { password: "wrong" } });
    expect(await readError(response)).toEqual({ status: 400, code: "account.wrong_password" });
    expect((await browser.send("GET", "/api/account")).status).toBe(200);
  });

  it("deletes the rows, the files and the Stripe customer", async () => {
    const person = await createUser();
    await upload(person.browser);
    await person.browser.ok("POST", "/api/tickets", { subject: "Question", body: "Text" });
    const customer = await createCustomer(person.organizationId);
    const calls = mockStripe({ [`/v1/customers/${customer}`]: { id: customer, deleted: true } });

    await person.browser.ok("DELETE", "/api/account", { password });

    expect(calls).toMatchObject([{ method: "DELETE", path: `/v1/customers/${customer}` }]);
    const { organizationId } = person;
    const left = await Promise.all([
      db.select().from(user).where(eq(user.id, person.id)),
      db.select().from(session).where(eq(session.userId, person.id)),
      db.select().from(member).where(eq(member.userId, person.id)),
      db.select().from(organization).where(eq(organization.id, organizationId)),
      db.select().from(file).where(eq(file.organizationId, organizationId)),
      db.select().from(ticket).where(eq(ticket.organizationId, organizationId)),
      db.select().from(ticketMessage).where(eq(ticketMessage.organizationId, organizationId)),
    ]);
    expect(left.flat()).toEqual([]);
    expect((await env.FILES.list({ prefix: `${organizationId}/` })).objects).toEqual([]);
  });

  it("deletes nothing when Stripe refuses to stop the payments", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const person = await createUser();
    await createCustomer(person.organizationId);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({ error: { type: "invalid_request_error" } }, { status: 400 }),
    );
    const response = await person.browser.send("DELETE", "/api/account", { body: { password } });
    expect(response.status).toBe(500);
    expect((await person.browser.send("GET", "/api/account")).status).toBe(200);
  });

  it.runIf(features.teams)(
    "refuses the only owner of a team, and keeps the team when a member leaves",
    async () => {
      const owner = await createUser();
      const guest = await createUser();
      await join(owner, guest);
      const refused = await owner.browser.send("DELETE", "/api/account", { body: { password } });
      expect(await readError(refused)).toEqual({ status: 409, code: "account.owns_team" });

      await upload(guest.browser, "shared", "shared.txt");
      await guest.browser.ok("DELETE", "/api/account", { password });
      const files = await owner.browser.ok<{ files: unknown[] }>("GET", "/api/files");
      expect(files.files).toMatchObject([{ name: "shared.txt" }]);
      expect(await db.select().from(invitation).where(eq(invitation.email, guest.email))).toEqual(
        [],
      );
    },
  );
});
