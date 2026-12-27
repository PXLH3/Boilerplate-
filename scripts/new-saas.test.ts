import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { getIdentityError, updateManifest, updateSite } from "./new-saas.ts";

const valid = { name: "L'Atelier $& Co", slug: "my-saas-2", domain: "my-saas.co.uk" };
const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

describe("getIdentityError", () => {
  it("accepts a valid identity", () => {
    expect(getIdentityError(valid)).toBeNull();
  });

  it.each([
    ["an empty name", { name: " " }],
    ["a name that would break the source", { name: 'a", slug: "b' }],
    ["a slug with upper case letters", { slug: "MySaas" }],
    ["a slug that ends with a dash", { slug: "my-saas-" }],
    ["a slug too long for a bucket name", { slug: "a".repeat(41) }],
    ["a full address instead of a domain", { domain: "https://my-saas.com" }],
    ["a domain without an extension", { domain: "localhost" }],
  ])("refuses %s", (_, change) => {
    expect(getIdentityError({ ...valid, ...change })).not.toBeNull();
  });
});

describe("updates of the real files", () => {
  it("rewrites the identity and nothing else", async () => {
    const before = await read("../packages/config/src/site.ts");
    const after = updateSite(before, valid);
    expect(after).toContain(`name: "L'Atelier $& Co"`);
    expect(after).toContain('slug: "my-saas-2"');
    expect(after).toContain('domain: "my-saas.co.uk"');
    expect(after).toContain('supportEmail: "support@my-saas.co.uk"');
    expect(after).toContain('senderEmail: "hello@my-saas.co.uk"');
    const changed = after.split("\n").filter((line, index) => line !== before.split("\n")[index]);
    expect(changed).toHaveLength(5);
  });

  it("keeps the manifest valid", async () => {
    const manifest = updateManifest(await read("../apps/app/public/manifest.webmanifest"), "New");
    expect(JSON.parse(manifest)).toMatchObject({ name: "New", short_name: "New", start_url: "/" });
  });

  it("fails when a property is missing, instead of doing nothing", () => {
    expect(() => updateSite("export const site = {};", valid)).toThrow("name");
  });
});
