import { features } from "@repo/config/features";
import { getUrls } from "@repo/config/site";
import { member, session } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Browser,
  createUser,
  db,
  join,
  password,
  readEmails,
  readError,
  readLink,
} from "./helpers.ts";

afterEach(() => vi.restoreAllMocks());

describe("signup and sign-in", () => {
  it("creates one personal organization owned by the new user", async () => {
    const user = await createUser();
    const memberships = await db.select().from(member).where(eq(member.userId, user.id));
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({ role: "owner", organizationId: user.organizationId });
  });

  it("refuses sign-in until the email is confirmed", async () => {
    const browser = new Browser();
    const email = `test-agent-${crypto.randomUUID()}@example.com`;
    await browser.ok("POST", "/api/auth/sign-up/email", { name: "T", email, password });
    const response = await browser.send("POST", "/api/auth/sign-in/email", {
      body: { email, password },
    });
    expect(await readError(response)).toEqual({ status: 403, code: "EMAIL_NOT_VERIFIED" });
  });

  it("writes emails in the language of the account", async () => {
    const french = await createUser({ locale: "fr" });
    const english = await createUser({ locale: "en" });
    expect((await readEmails(french.email))[0]?.subject).toContain("Confirmez");
    expect((await readEmails(english.email))[0]?.subject).toContain("Confirm your");
  });

  it("refuses an unknown language", async () => {
    const response = await new Browser().send("POST", "/api/auth/sign-up/email", {
      body: { name: "T", email: "test-agent-x@example.com", password, locale: "xx" },
    });
    expect(response.status).toBe(400);
  });

  it("changes the password with the emailed link and closes the old sessions", async () => {
    const user = await createUser();
    await user.browser.ok("POST", "/api/auth/request-password-reset", {
      email: user.email,
      redirectTo: "/reset-password",
    });
    const response = await new Browser().send("GET", await readLink(user.email));
    const token = new URL(response.headers.get("location") ?? "").searchParams.get("token");
    await new Browser().ok("POST", "/api/auth/reset-password", {
      token,
      newPassword: "another long password",
    });
    expect((await user.browser.send("GET", "/api/account")).status).toBe(401);
    const signIn = (candidate: string) =>
      new Browser().send("POST", "/api/auth/sign-in/email", {
        body: { email: user.email, password: candidate },
      });
    expect((await signIn(password)).status).toBe(401);
    expect((await signIn("another long password")).status).toBe(200);
  });

  it("limits the attempts of one address", async () => {
    const browser = new Browser();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const response = await browser.send("POST", "/api/auth/sign-in/email", {
        body: { email: "test-agent-nobody@example.com", password },
      });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 10)).not.toContain(429);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("Turnstile outside local", () => {
  const signIn = (headers: Record<string, string>, env: Partial<Env> = {}) =>
    new Browser().send("POST", "/api/auth/sign-in/email", {
      body: { email: "test-agent-nobody@example.com", password },
      headers,
      env: { ENVIRONMENT: "staging", ...env },
    });

  it("refuses a missing token, a refused token and a missing secret", async () => {
    const refused = { status: 403, code: "turnstile.failed" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ success: false }));
    expect(await readError(await signIn({}))).toEqual(refused);
    expect(await readError(await signIn({ "x-turnstile-token": "bad" }))).toEqual(refused);
    expect(
      await readError(await signIn({ "x-turnstile-token": "any" }, { TURNSTILE_SECRET_KEY: "" })),
    ).toEqual(refused);
  });

  it("lets a valid token through", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ success: true }));
    const response = await signIn({ "x-turnstile-token": "good", origin: getUrls("staging").app });
    expect(await readError(response)).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
  });
});

describe("organizations", () => {
  it.runIf(features.teams)(
    "lets an invited person join, and removes the access of a removed member at once",
    async () => {
      const owner = await createUser();
      const guest = await createUser();
      await join(owner, guest);
      const joined = await guest.browser.ok<{ organization: { id: string; role: string } }>(
        "GET",
        "/api/account",
      );
      expect(joined.organization).toMatchObject({ id: owner.organizationId, role: "member" });

      await owner.browser.ok("POST", "/api/auth/organization/remove-member", {
        memberIdOrEmail: guest.email,
      });
      const after = await guest.browser.ok<{ organization: { id: string } }>("GET", "/api/account");
      expect(after.organization.id).toBe(guest.organizationId);
    },
  );

  it.runIf(features.teams)("does not let a plain member invite someone", async () => {
    const owner = await createUser();
    const guest = await createUser();
    await join(owner, guest);
    const response = await guest.browser.send("POST", "/api/auth/organization/invite-member", {
      body: { email: "test-agent-other@example.com", role: "member" },
    });
    expect(response.status).toBe(403);
  });

  it.runIf(features.teams)("never gives a team back to its founder who left it", async () => {
    const founder = await createUser();
    const heir = await createUser();
    await join(founder, heir, "owner");
    await founder.browser.ok("POST", "/api/auth/organization/leave", {
      organizationId: founder.organizationId,
    });
    // The dashboard sends several requests at once: they must create a single organization.
    const answers = await Promise.all(
      Array.from({ length: 4 }, () =>
        founder.browser.ok<{ organization: { id: string; role: string } }>("GET", "/api/account"),
      ),
    );
    expect(new Set(answers.map(({ organization }) => organization.id)).size).toBe(1);
    expect(answers[0]?.organization.role).toBe("owner");
    expect(answers[0]?.organization.id).not.toBe(founder.organizationId);

    const members = await db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.organizationId, founder.organizationId));
    expect(members).toEqual([{ userId: heir.id }]);
  });

  it("never deletes an organization through Better Auth", async () => {
    const owner = await createUser();
    const response = await owner.browser.send("POST", "/api/auth/organization/delete", {
      body: { organizationId: owner.organizationId },
    });
    expect(response.ok).toBe(false);
  });
});

describe("private routes", () => {
  it.each([
    ["GET", "/api/account"],
    ["GET", "/api/account/export"],
    ["DELETE", "/api/account"],
    ["GET", "/api/billing"],
    ["POST", "/api/billing/checkout"],
    ["POST", "/api/billing/portal"],
    ["GET", "/api/files"],
    ["POST", "/api/files"],
    ["GET", "/api/files/x/content"],
    ["DELETE", "/api/files/x"],
    ["GET", "/api/tickets"],
    ["POST", "/api/tickets"],
    ["GET", "/api/tickets/x"],
    ["POST", "/api/tickets/x/messages"],
    ["GET", "/api/admin/kpis"],
  ])("%s %s refuses a visitor", async (method, path) => {
    const response = await new Browser().send(method, path);
    expect(response.status).toBe(401);
  });

  it("refuses an expired session", async () => {
    const user = await createUser();
    await db
      .update(session)
      .set({ expiresAt: new Date(0) })
      .where(eq(session.userId, user.id));
    expect((await user.browser.send("GET", "/api/account")).status).toBe(401);
  });

  it("refuses a form sent from another site", async () => {
    const user = await createUser();
    const form = new FormData();
    form.set("file", new File(["x"], "x.txt"));
    const response = await user.browser.send("POST", "/api/files", {
      form,
      headers: { origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
  });
});
