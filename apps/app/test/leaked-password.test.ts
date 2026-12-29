import { afterEach, expect, it, vi } from "vitest";
import { isLeakedPassword } from "../src/server/lib/leaked-password.ts";
import { Browser, createUser, password, readEmails, readError } from "./helpers.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const leaked = "password123";
/** SHA-1 of `leaked`, computed apart from the code under test. */
const leakedHash = "CBFDAC6008F9CAB4083784CBD1874F76618D2A97";
const refused = { status: 400, code: "PASSWORD_COMPROMISED" };

/** Answers like Have I Been Pwned, and records the addresses asked. */
function mockService(answer: () => Promise<Response> | Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => answer());
}

/** Answer that lists the leaked password, among others. */
const list = () => new Response(`${"0".repeat(35)}:3\r\n${leakedHash.slice(5)}:2254650\r\n`);

it("only sends five characters of the hash", async () => {
  const service = mockService(list);
  expect(await isLeakedPassword(leaked)).toBe(true);
  expect(await isLeakedPassword(password)).toBe(false);
  expect(service.mock.calls.map(([url]) => String(url))).toEqual([
    `https://api.pwnedpasswords.com/range/${leakedHash.slice(0, 5)}`,
    expect.stringMatching(/\/range\/[0-9A-F]{5}$/),
  ]);
});

it("refuses a leaked password at signup, on a change and on a reset", async () => {
  const { browser, email } = await createUser();
  await browser.ok("POST", "/api/auth/request-password-reset", { email });
  const token = (await readEmails(email)).at(-1)?.text.match(/reset-password\/([^?\s]+)/)?.[1];
  mockService(list);

  const address = `test-agent-${crypto.randomUUID()}@example.com`;
  const signup = await new Browser().send("POST", "/api/auth/sign-up/email", {
    body: { name: "Test", email: address, password: leaked, locale: "en" },
  });
  expect(await readError(signup)).toEqual(refused);
  expect(await readEmails(address)).toEqual([]);

  const change = await browser.send("POST", "/api/auth/change-password", {
    body: { currentPassword: password, newPassword: leaked },
  });
  expect(await readError(change)).toEqual(refused);
  const reset = await browser.send("POST", "/api/auth/reset-password", {
    body: { token, newPassword: leaked },
  });
  expect(await readError(reset)).toEqual(refused);

  // The refusals changed nothing: the link still works with another password.
  await browser.ok("POST", "/api/auth/reset-password", { token, newPassword: "another one 42" });
});

it("still lets someone sign in with an old password that leaked since", async () => {
  const { email } = await createUser();
  const service = mockService(list);
  await new Browser().ok("POST", "/api/auth/sign-in/email", { email, password });
  expect(service).not.toHaveBeenCalled();
});

it("accepts the password when the service is down, unreadable or too slow", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mockService(() => new Response("Down", { status: 503 }));
  expect(await isLeakedPassword(leaked)).toBe(false);
  mockService(() => Promise.reject(new TypeError("Network")));
  expect(await isLeakedPassword(leaked)).toBe(false);
  expect(JSON.stringify(log.mock.calls)).not.toContain(leaked);

  vi.useFakeTimers();
  mockService(() => new Promise(() => {}));
  const slow = isLeakedPassword(leaked);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await slow).toBe(false);
  expect(log).toHaveBeenCalledTimes(3);
});
