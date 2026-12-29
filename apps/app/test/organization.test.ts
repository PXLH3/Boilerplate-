import { env } from "cloudflare:workers";
import { features } from "@repo/config/features";
import { file, member, organization, ticket } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createUser, db, join, password, readError, type TestUser, upload } from "./helpers.ts";
import { createCustomer, mockStripe } from "./stripe.ts";

afterEach(() => vi.restoreAllMocks());

interface Account {
  organization: { id: string; name: string; role: string };
}

/** Reads the organization in which a user works now. */
async function readActive({ browser }: TestUser): Promise<Account["organization"]> {
  return (await browser.ok<Account>("GET", "/api/account")).organization;
}

/** Creates a second organization, which becomes the active one. */
async function createTeam(owner: TestUser, name = "Team"): Promise<TestUser> {
  const { id } = await owner.browser.ok<{ id: string }>("POST", "/api/auth/organization/create", {
    name,
    slug: crypto.randomUUID(),
  });
  return { ...owner, organizationId: id };
}

/** Asks for the deletion of an organization, with the right password by default. */
function remove({ browser }: TestUser, organizationId: string, secret = password) {
  return browser.send("DELETE", "/api/organization", {
    body: { organizationId, password: secret },
  });
}

describe.runIf(features.teams)("name of an organization", () => {
  const rename = ({ browser, organizationId }: TestUser, name: string) =>
    browser.send("POST", "/api/auth/organization/update", {
      body: { organizationId, data: { name } },
    });

  it("is changed by a manager, without the spaces around it", async () => {
    const owner = await createUser();
    expect((await rename(owner, "  Atelier Nord  ")).status).toBe(200);
    expect((await readActive(owner)).name).toBe("Atelier Nord");
  });

  it("is refused when empty or too long, at the creation too", async () => {
    const owner = await createUser();
    for (const name of ["   ", "a".repeat(101)]) {
      expect(await readError(await rename(owner, name))).toEqual({
        status: 400,
        code: "VALIDATION_ERROR",
      });
      const created = await owner.browser.send("POST", "/api/auth/organization/create", {
        body: { name, slug: crypto.randomUUID() },
      });
      expect(created.status).toBe(400);
    }
    expect((await readActive(owner)).name).toBe("Test");
  });

  it("is not changed by a plain member", async () => {
    const owner = await createUser();
    const guest = await createUser();
    await join(owner, guest);
    const response = await rename({ ...guest, organizationId: owner.organizationId }, "Mine");
    expect(response.status).toBe(403);
    expect((await readActive(owner)).name).toBe("Test");
  });
});

describe.runIf(features.teams)("leaving an organization", () => {
  const leave = ({ browser }: TestUser, organizationId: string) =>
    browser.send("POST", "/api/auth/organization/leave", { body: { organizationId } });

  it("removes the access at once and goes back to the other organization", async () => {
    const owner = await createUser();
    const guest = await createUser();
    await join(owner, guest);
    await upload(guest.browser, "shared", "shared.txt");
    expect((await leave(guest, owner.organizationId)).status).toBe(200);

    expect((await readActive(guest)).id).toBe(guest.organizationId);
    const left = await guest.browser.ok<{ files: unknown[] }>("GET", "/api/files");
    expect(left.files).toEqual([]);
    const kept = await owner.browser.ok<{ files: unknown[] }>("GET", "/api/files");
    expect(kept.files).toMatchObject([{ name: "shared.txt" }]);
  });

  it("is refused to the only owner", async () => {
    const owner = await createUser();
    const guest = await createUser();
    await join(owner, guest);
    expect(await readError(await leave(owner, owner.organizationId))).toEqual({
      status: 400,
      code: "YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER",
    });
    expect((await readActive(owner)).role).toBe("owner");
  });
});

describe.runIf(features.teams)("deletion of an organization", () => {
  it("removes its payments, files and rows, and nothing of the other one", async () => {
    const person = await createUser();
    await upload(person.browser, "mine", "mine.txt");
    const team = await createTeam(person);
    const guest = await createUser();
    await join(team, guest);
    await upload(guest.browser, "shared", "shared.txt");
    await team.browser.ok("POST", "/api/tickets", { subject: "Question", body: "Text" });
    const customer = await createCustomer(team.organizationId);
    const calls = mockStripe({ [`/v1/customers/${customer}`]: { id: customer, deleted: true } });

    expect((await remove(team, team.organizationId)).status).toBe(200);

    expect(calls).toMatchObject([{ method: "DELETE", path: `/v1/customers/${customer}` }]);
    const { organizationId } = team;
    const left = await Promise.all([
      db.select().from(organization).where(eq(organization.id, organizationId)),
      db.select().from(member).where(eq(member.organizationId, organizationId)),
      db.select().from(file).where(eq(file.organizationId, organizationId)),
      db.select().from(ticket).where(eq(ticket.organizationId, organizationId)),
    ]);
    expect(left.flat()).toEqual([]);
    expect((await env.FILES.list({ prefix: `${organizationId}/` })).objects).toEqual([]);

    // Both people go back to their own organization, and it is intact.
    expect((await readActive(person)).id).toBe(person.organizationId);
    expect((await readActive(guest)).id).toBe(guest.organizationId);
    const { files } = await person.browser.ok<{ files: unknown[] }>("GET", "/api/files");
    expect(files).toMatchObject([{ name: "mine.txt" }]);
  });

  it("is refused without the password, or to anyone but an owner", async () => {
    const team = await createTeam(await createUser());
    const admin = await createUser();
    await join(team, admin, "admin");
    expect(await readError(await remove(team, team.organizationId, "wrong"))).toEqual({
      status: 400,
      code: "account.wrong_password",
    });
    expect(await readError(await remove(admin, team.organizationId))).toEqual({
      status: 403,
      code: "auth.forbidden",
    });
    expect((await readActive(team)).id).toBe(team.organizationId);
  });

  it("is refused for the only organization of a user", async () => {
    const person = await createUser();
    expect(await readError(await remove(person, person.organizationId))).toEqual({
      status: 409,
      code: "organization.only_one",
    });
  });

  it("is refused when another tab changed the active organization", async () => {
    const person = await createUser();
    await createTeam(person);
    expect(await readError(await remove(person, person.organizationId))).toEqual({
      status: 409,
      code: "organization.not_active",
    });
    expect(await db.select().from(member).where(eq(member.userId, person.id))).toHaveLength(2);
  });

  it("deletes nothing when Stripe refuses to stop the payments", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const team = await createTeam(await createUser());
    await upload(team.browser, "shared", "shared.txt");
    await createCustomer(team.organizationId);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({ error: { type: "invalid_request_error" } }, { status: 400 }),
    );
    expect((await remove(team, team.organizationId)).status).toBe(500);
    const { files } = await team.browser.ok<{ files: unknown[] }>("GET", "/api/files");
    expect(files).toMatchObject([{ name: "shared.txt" }]);
  });
});

describe.runIf(!features.teams)("organizations without teams", () => {
  it("cannot be renamed, left nor deleted", async () => {
    const person = await createUser();
    const { organizationId } = person;
    const answers = [
      await remove(person, organizationId),
      ...(await Promise.all(
        ["update", "leave"].map((path) =>
          person.browser.send("POST", `/api/auth/organization/${path}`, {
            body: { organizationId, data: { name: "Other" } },
          }),
        ),
      )),
    ];
    for (const answer of answers) {
      expect(await readError(answer)).toEqual({ status: 404, code: "not_found" });
    }
  });
});
