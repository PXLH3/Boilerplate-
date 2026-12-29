import { getLookupKey, getPlanIdByLookupKey } from "@repo/config/plans";
import { getEnvironment, getUrls, site } from "@repo/config/site";
import { formatBytes, formatMoney, formatPercent } from "@repo/i18n/format";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDeviceName } from "../src/client/lib/device.ts";
import { readAskedLocale } from "../src/client/lib/locale.ts";
import { createRandomId } from "../src/client/lib/random.ts";
import { getSafeRedirect } from "../src/client/lib/redirect.ts";
import { renderEmail, sendEmail } from "../src/server/lib/email.ts";
import { getNetwork, isTemporaryEmail, normalizeEmail } from "../src/server/lib/free-use.ts";
import { paidPlan } from "./helpers.ts";

/** Makes the spaces of `Intl` comparable: it uses several kinds of them. */
const normalize = (text: string) => text.replace(/\s/g, " ");

describe("getSafeRedirect", () => {
  const origin = "https://app.example.com";
  it.each([
    ["/support?id=1", "/support?id=1"],
    [null, "/"],
    ["https://evil.example/x", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["javascript:alert(1)", "/"],
  ])("turns %s into %s", (target, expected) => {
    expect(getSafeRedirect(target, origin)).toBe(expected);
  });
});

describe("normalizeEmail", () => {
  it.each([
    ["Jane.Doe+trial@Gmail.com", "janedoe@gmail.com"],
    ["janedoe@googlemail.com", "janedoe@gmail.com"],
    ["jane.doe+2@example.com", "jane.doe@example.com"],
    ["+jane@example.com", "+jane@example.com"],
  ])("turns %s into %s", (email, expected) => {
    expect(normalizeEmail(email)).toBe(expected);
  });
});

describe("isTemporaryEmail", () => {
  it.each([
    ["a@yopmail.com", true],
    ["a@inbox.YOPMAIL.com", true],
    ["a@gmail.com", false],
    ["a@orange.fr", false],
    // Services that hide an address but keep it: their users are real customers.
    ["a@privaterelay.appleid.com", false],
    ["a@duck.com", false],
  ])("answers about %s: %s", (email, expected) => {
    expect(isTemporaryEmail(email)).toBe(expected);
  });
});

describe("getNetwork", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd", "2001:db8:1:2"],
    ["2001:db8:1:2::1", "2001:db8:1:2"],
    ["2001:DB8::1", "2001:db8:0:0"],
  ])("groups %s as %s", (ip, expected) => {
    expect(getNetwork(ip)).toBe(expected);
  });
});

describe("createRandomId", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("works on a page opened over HTTP, where the browser has no randomUUID", () => {
    const { crypto } = globalThis;
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const ids = new Set(Array.from({ length: 50 }, createRandomId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("readAskedLocale", () => {
  const app = "https://app.example.com";
  it.each([
    ["/login?lang=fr", "fr", "/login"],
    ["/login?redirect=%2Fteam&lang=en#top", "en", "/login?redirect=%2Fteam#top"],
    ["/login?lang=xx", undefined, "/login"],
    ["/login?redirect=%2F", undefined, "/login?redirect=%2F"],
  ])("reads %s once and removes the language", (path, locale, rest) => {
    expect(readAskedLocale(app + path)).toEqual({ locale, href: app + rest });
  });
});

describe("getDeviceName", () => {
  const safari = "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  const chrome = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
  it.each([
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome}`, "Chrome · Windows"],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Edg/143.0.0.0`, "Edge · Windows"],
    [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${safari}`, "Safari · Mac"],
    [`Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${safari}`, "Safari · iPhone"],
    [`Mozilla/5.0 (Linux; Android 15; Pixel 9) ${chrome}`, "Chrome · Android"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", "Firefox · Linux"],
    ["curl/8.5.0", null],
    [null, null],
  ])("reads %s", (userAgent, expected) => {
    expect(getDeviceName(userAgent)).toBe(expected);
  });
});

describe("configuration", () => {
  it("treats an unknown mode as local, never as production", () => {
    expect(getEnvironment(undefined)).toBe("local");
    expect(getEnvironment("development")).toBe("local");
    expect(getUrls("production").app).toBe(`https://app.${site.domain}`);
  });

  it("finds a plan by its lookup key only", () => {
    expect(getPlanIdByLookupKey(getLookupKey(paidPlan, "year"))).toBe(paidPlan);
    expect(getPlanIdByLookupKey("pro_week")).toBeNull();
    expect(getPlanIdByLookupKey(null)).toBeNull();
  });
});

describe("formats", () => {
  it("follows the language", () => {
    expect(normalize(formatMoney(1900, "eur", "en"))).toBe("€19");
    expect(normalize(formatMoney(1950, "eur", "fr"))).toBe("19,50 €");
    expect(normalize(formatBytes(10 * 1024 ** 3, "fr"))).toBe("10 Go");
    expect(formatBytes(0, "en")).toBe("0 byte");
    expect(formatPercent(null, "en")).toBe("–");
  });
});

describe("emails", () => {
  const message = renderEmail({
    locale: "en",
    subject: "Hello\r\nBcc: x@example.com",
    paragraphs: ["<script>alert(1)</script>"],
    action: { label: "Go", url: 'https://example.com/?a="b"' },
  });

  it("escapes every value and keeps the subject on one line", () => {
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("?a=&quot;b&quot;");
    expect(message.subject).toBe("Hello Bcc: x@example.com");
  });

  it("reaches the email service in production only", async () => {
    const send = vi.fn();
    const put = vi.fn();
    const env = (ENVIRONMENT: string) =>
      ({ ENVIRONMENT, EMAIL: { send }, FILES: { put } }) as never;
    await sendEmail(env("staging"), "a@example.com", message);
    expect(send).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledOnce();
    await sendEmail(env("production"), "a@example.com", message);
    expect(send).toHaveBeenCalledOnce();
    expect(put).toHaveBeenCalledOnce();
  });
});
