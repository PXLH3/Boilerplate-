import { auditLog, session } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Browser,
  createUser,
  db,
  paidPlan,
  password,
  readError,
  type TestUser,
  upload,
} from "./helpers.ts";
import { createCustomer, fakeSubscription, mockStripe, sendEvent } from "./stripe.ts";

afterEach(() => vi.restoreAllMocks());

const readActions = async (targetId: string) =>
  (await db.select().from(auditLog).where(eq(auditLog.targetId, targetId))).map(
    ({ action, actorId }) => ({ action, actorId }),
  );

describe("the two locks", () => {
  const paths = [
    "/api/admin/kpis",
    "/api/admin/customers",
    "/api/admin/customers/x",
    "/api/admin/tickets",
    "/api/admin/tickets/x",
    "/api/admin/webhooks",
    "/api/admin/audit-log",
    "/api/admin/system",
    "/api/admin/emails",
    "/api/admin/subscriptions",
    "/api/admin/experiments",
    "/api/admin/verification",
  ];

  it("refuses an organization owner without the admin role on every route", async () => {
    const { browser } = await createUser();
    for (const path of paths) {
      expect(await readError(await browser.send("GET", path))).toEqual({
        status: 403,
        code: "auth.forbidden",
      });
    }
  });

  it("closes the admin endpoints of Better Auth, even to an admin", async () => {
    const { browser, id } = await createUser({ admin: true });
    const response = await browser.send("POST", "/api/auth/admin/set-role", {
      body: { userId: id, role: "user" },
    });
    expect(response.status).toBe(404);
  });

  it("asks for a valid Cloudflare Access token outside local", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { browser } = await createUser({ admin: true });
    const issuer = "https://team.cloudflareaccess.com";
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const other = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "key", alg: "RS256" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ keys: [jwk] }));
    const sign = (key: CryptoKey, audience: string) =>
      new SignJWT({})
        .setProtectedHeader({ alg: "RS256", kid: "key" })
        .setIssuer(issuer)
        .setAudience(audience)
        .setExpirationTime("5m")
        .sign(key);
    // The cookie names change with the environment, so the role lock answers 401 after this one.
    const ask = async (token?: string, env: Partial<Env> = {}) =>
      readError(
        await browser.send("GET", "/api/admin/kpis", {
          headers: token ? { "cf-access-jwt-assertion": token } : {},
          env: { ENVIRONMENT: "staging", ...env },
        }),
      );
    const refused = { status: 403, code: "admin.access_required" };
    expect(await ask()).toEqual(refused);
    expect(await ask(await sign(other.privateKey, "test-audience"))).toEqual(refused);
    expect(await ask(await sign(privateKey, "another-audience"))).toEqual(refused);
    const valid = await sign(privateKey, "test-audience");
    expect(await ask(valid, { ACCESS_AUD: "" })).toEqual(refused);
    expect(await ask(valid)).toEqual({ status: 401, code: "auth.unauthorized" });
  });
});

describe("customers", () => {
  it("finds a customer by the start of the email, without any token", async () => {
    const admin = await createUser({ admin: true });
    const customer = await createUser();
    const search = customer.email.slice(0, 30);
    const list = await admin.browser.ok<unknown[]>("GET", `/api/admin/customers?search=${search}`);
    expect(list).toMatchObject([{ id: customer.id, email: customer.email }]);

    const response = await admin.browser.send("GET", `/api/admin/customers/${customer.id}`);
    const text = await response.text();
    const [open] = await db.select().from(session).where(eq(session.userId, customer.id));
    expect(text).toContain(customer.organizationId);
    expect(text).not.toContain(open?.token);
  });

  it("blocks and unblocks an account", async () => {
    const admin = await createUser({ admin: true });
    const customer = await createUser();
    await admin.browser.ok("POST", `/api/admin/customers/${customer.id}/ban`);
    expect((await customer.browser.send("GET", "/api/account")).status).toBe(401);
    const signIn = () =>
      new Browser().send("POST", "/api/auth/sign-in/email", {
        body: { email: customer.email, password },
      });
    expect(await readError(await signIn())).toEqual({ status: 403, code: "BANNED_USER" });
    await admin.browser.ok("POST", `/api/admin/customers/${customer.id}/unban`);
    expect((await signIn()).status).toBe(200);
    expect(await readActions(customer.id)).toEqual([
      { action: "user.ban", actorId: admin.id },
      { action: "user.unban", actorId: admin.id },
    ]);
  });

  it("offers and ends a free access", async () => {
    const admin = await createUser({ admin: true });
    const customer = await createUser();
    const path = `/api/admin/customers/${customer.id}`;
    const offer = {
      organizationId: customer.organizationId,
      planId: paidPlan,
      reason: "Beta tester",
    };
    const past = await admin.browser.send("POST", `${path}/free-access`, {
      body: { ...offer, endsAt: "2020-01-01T00:00:00.000Z" },
    });
    expect(past.status).toBe(400);

    await admin.browser.ok("POST", `${path}/free-access`, {
      ...offer,
      endsAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const readPlan = async () =>
      (await customer.browser.ok<{ plan: string }>("GET", "/api/billing")).plan;
    expect(await readPlan()).toBe(paidPlan);

    const detail = await admin.browser.ok<{
      organizations: { freeAccess: { id: string }[] }[];
    }>("GET", path);
    await admin.browser.ok(
      "DELETE",
      `${path}/free-access/${detail.organizations[0]?.freeAccess[0]?.id}`,
    );
    expect(await readPlan()).toBe("free");
    expect(await readActions(customer.organizationId)).toEqual([
      { action: "free_access.grant", actorId: admin.id },
      { action: "free_access.revoke", actorId: admin.id },
    ]);
  });
});

describe("impersonation", () => {
  const impersonate = (admin: TestUser, customer: TestUser) =>
    admin.browser.send("POST", `/api/admin/customers/${customer.id}/impersonate`);

  it("acts as the customer for one hour at most, then goes back", async () => {
    const admin = await createUser({ admin: true });
    const customer = await createUser();
    expect((await impersonate(admin, customer)).status).toBe(200);

    const account = await admin.browser.ok("GET", "/api/account");
    expect(account).toMatchObject({ impersonated: true, user: { email: customer.email } });
    const sessions = await db.select().from(session).where(eq(session.userId, customer.id));
    const borrowed = sessions.find(({ impersonatedBy }) => impersonatedBy === admin.id);
    expect(borrowed?.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60 * 1000);
    expect((await admin.browser.send("GET", "/api/admin/kpis")).status).toBe(403);

    await admin.browser.ok("POST", "/api/account/stop-impersonating");
    expect(await admin.browser.ok("GET", "/api/account")).toMatchObject({
      impersonated: false,
      user: { email: admin.email },
    });
    expect(await readActions(customer.id)).toEqual([
      { action: "user.impersonate", actorId: admin.id },
      { action: "user.stop_impersonating", actorId: admin.id },
    ]);
  });

  it("refuses payments, account changes, exports and deletion", async () => {
    const admin = await createUser({ admin: true });
    const customer = await createUser();
    await impersonate(admin, customer);
    const attempts: [string, string, unknown?][] = [
      ["POST", "/api/billing/checkout", { planId: paidPlan, interval: "month" }],
      ["POST", "/api/billing/portal"],
      ["GET", "/api/account/export"],
      ["DELETE", "/api/account", { password }],
      ["DELETE", "/api/organization", { organizationId: customer.organizationId, password }],
      ["POST", "/api/auth/change-email", { newEmail: "test-agent-new@example.com" }],
      [
        "POST",
        "/api/auth/change-password",
        { currentPassword: password, newPassword: "x".repeat(10) },
      ],
      ["POST", "/api/auth/update-user", { name: "Changed" }],
    ];
    for (const [method, path, body] of attempts) {
      expect(await readError(await admin.browser.send(method, path, { body }))).toEqual({
        status: 403,
        code: "impersonation.forbidden",
      });
    }
  });

  it("refuses another admin", async () => {
    const admin = await createUser({ admin: true });
    const colleague = await createUser({ admin: true });
    expect((await impersonate(admin, colleague)).status).toBe(403);
  });
});

describe("webhook retry", () => {
  it("runs a failed event again and leaves a trace", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = await createUser({ admin: true });
    const customer = await createUser();
    const stripeCustomer = await createCustomer(customer.organizationId);
    const id = `sub_${crypto.randomUUID()}`;
    const eventId = `evt_${crypto.randomUUID()}`;
    mockStripe({});
    await sendEvent(eventId, "customer.subscription.created", { id });
    const list = await admin.browser.ok<unknown[]>("GET", "/api/admin/webhooks");
    expect(list).toContainEqual(expect.objectContaining({ id: eventId, status: "failed" }));

    mockStripe({
      [`/v1/events/${eventId}`]: {
        id: eventId,
        type: "customer.subscription.created",
        data: { object: { id } },
      },
      [`/v1/subscriptions/${id}`]: fakeSubscription(id, stripeCustomer),
    });
    await admin.browser.ok("POST", `/api/admin/webhooks/${eventId}/retry`);
    expect(await customer.browser.ok("GET", "/api/billing")).toMatchObject({ plan: paidPlan });
    expect(await readActions(eventId)).toEqual([{ action: "webhook.retry", actorId: admin.id }]);
  });

  it("shows the actions in the audit log", async () => {
    const admin = await createUser({ admin: true });
    const customer = await createUser();
    await upload(customer.browser);
    await admin.browser.ok("POST", `/api/admin/customers/${customer.id}/revoke-sessions`);
    expect((await customer.browser.send("GET", "/api/account")).status).toBe(401);
    const log = await admin.browser.ok<unknown[]>("GET", "/api/admin/audit-log");
    expect(log).toContainEqual(
      expect.objectContaining({
        action: "user.revoke_sessions",
        actorEmail: admin.email,
        targetId: customer.id,
      }),
    );
  });
});
