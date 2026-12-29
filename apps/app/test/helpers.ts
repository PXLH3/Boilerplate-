import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { products } from "@repo/config/commerce";
import { paidPlanIds } from "@repo/config/plans";
import { getUrls } from "@repo/config/site";
import { createDatabase } from "@repo/db";
import { freeAccess } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import worker from "../src/server/index.ts";

export const origin = getUrls("local").app;
/** Addresses listed in `ADMIN_EMAILS` for the requests of the tests. */
export const adminEmails = new Set<string>();
export const db = createDatabase(env.DB);
// The plans and the products are the ones of the SaaS, so the tests never name one. A SaaS that
// sells no such product skips its tests.
export const paidPlan = paidPlanIds[0];
export const largestPlan = paidPlanIds.at(-1) ?? paidPlan;
export const lifetimeProduct = products.find(({ plan }) => plan);
export const physicalProduct = products.find(({ physical }) => physical);
export const password = "correct horse battery";

interface SendOptions {
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  /** Replaces some bindings, to act as another environment. */
  env?: Partial<Env>;
}

/** Browser of one person: it keeps the cookies and has its own IP address for the rate limits. */
export class Browser {
  readonly cookies = new Map<string, string>();
  readonly ip = Array.from(crypto.getRandomValues(new Uint8Array(4))).join(".");

  /** Sends a request to the Worker and waits for its background work, such as emails. */
  async send(method: string, path: string, options: SendOptions = {}): Promise<Response> {
    const headers = new Headers({ origin, "cf-connecting-ip": this.ip });
    if (this.cookies.size > 0) {
      headers.set(
        "cookie",
        [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      );
    }
    if (options.body !== undefined) headers.set("content-type", "application/json");
    for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);

    const request = new Request(new URL(path, origin), {
      method,
      headers,
      redirect: "manual",
      body: options.form ?? (options.body === undefined ? null : JSON.stringify(options.body)),
    });
    const context = createExecutionContext();
    if (!worker.fetch) throw new Error("The Worker has no fetch handler");
    const response = await worker.fetch(
      request as Parameters<typeof worker.fetch>[0],
      { ...env, ADMIN_EMAILS: [...adminEmails].join(","), ...options.env },
      context,
    );
    await waitOnExecutionContext(context);

    for (const cookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = cookie.split("; ");
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      if (attributes.some((attribute) => attribute.toLowerCase() === "max-age=0")) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, pair.slice(separator + 1));
      }
    }
    return response;
  }

  /** Sends a request that must succeed, and returns its JSON body. */
  async ok<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.send(method, path, body === undefined ? {} : { body });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
    return JSON.parse(text) as T;
  }
}

/** Reads the status and the error code of a refused request. */
export async function readError(response: Response): Promise<{ status: number; code: unknown }> {
  const body = (await response.json()) as { code?: unknown };
  return { status: response.status, code: body.code };
}

export interface StoredEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Reads the emails kept for an address, oldest first. */
export async function readEmails(to: string): Promise<StoredEmail[]> {
  const { objects } = await env.FILES.list({ prefix: "outbox/" });
  const emails = await Promise.all(
    objects.map(async ({ key }) => (await env.FILES.get(key))?.json<StoredEmail>()),
  );
  return emails.filter((email) => email?.to === to) as StoredEmail[];
}

/** Returns the last link sent to an address. */
export async function readLink(to: string): Promise<string> {
  const link = (await readEmails(to)).at(-1)?.text.match(/https?:\/\/\S+/)?.[0];
  if (!link) throw new Error(`No link was sent to ${to}`);
  return link;
}

export interface TestUser {
  browser: Browser;
  id: string;
  email: string;
  organizationId: string;
}

/** Returns the last six-digit code emailed to an address. */
export async function readCode(to: string): Promise<string> {
  const code = (await readEmails(to)).at(-1)?.text.match(/\b\d{6}\b/)?.[0];
  if (!code) throw new Error(`No code was sent to ${to}`);
  return code;
}

interface UserOptions {
  locale?: string;
  /** Must start with `test-agent-` and end with `@example.com`. Random by default. */
  email?: string;
  /** `true` also gives the code of the second factor, so that the panel is open. */
  admin?: boolean | "without-code";
}

/** Creates an account through the API, confirms its email and signs in. */
export async function createUser(options: UserOptions = {}): Promise<TestUser> {
  const browser = new Browser();
  const email = options.email ?? `test-agent-${crypto.randomUUID()}@example.com`;
  if (options.admin) adminEmails.add(email);
  await browser.ok("POST", "/api/auth/sign-up/email", {
    name: "Test",
    email,
    password,
    locale: options.locale ?? "en",
  });
  await browser.send("GET", await readLink(email));
  const account = await browser.ok<{ user: { id: string }; organization: { id: string } }>(
    "GET",
    "/api/account",
  );
  if (options.admin === true) {
    await browser.ok("POST", "/api/admin/verification/send");
    await browser.ok("POST", "/api/admin/verification/check", { code: await readCode(email) });
  }
  return { browser, id: account.user.id, email, organizationId: account.organization.id };
}

/** Offers the largest plan to an organization for an hour, and returns the ID of the offer. */
export async function offerPlan(organizationId: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(freeAccess).values({
    id,
    organizationId,
    planId: largestPlan,
    reason: "Test",
    endsAt: new Date(Date.now() + 60 * 60 * 1000),
    grantedBy: "test",
  });
  return id;
}

/** Adds a member to the organization of another user, through an invitation. */
export async function join(owner: TestUser, guest: TestUser, role = "member"): Promise<void> {
  // Its plan may have a single place: a larger one is offered, only while the guest joins.
  const offer = await offerPlan(owner.organizationId);
  const { id } = await owner.browser.ok<{ id: string }>(
    "POST",
    "/api/auth/organization/invite-member",
    { email: guest.email, role },
  );
  await guest.browser.ok("POST", "/api/auth/organization/accept-invitation", { invitationId: id });
  await db.delete(freeAccess).where(eq(freeAccess.id, offer));
}

/** Uploads a small text file and returns the response. */
export function upload(browser: Browser, content = "hello", name = "note.txt"): Promise<Response> {
  const form = new FormData();
  form.set("file", new File([content], name, { type: "text/plain" }));
  return browser.send("POST", "/api/files", { form });
}
