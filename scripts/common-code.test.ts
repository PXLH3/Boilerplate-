import { describe, expect, it } from "vitest";
import { findChanges, findUselessExceptions, isOwned } from "./common-code.ts";
import { createManifest, getReleaseError } from "./release.ts";

const common = { "apps/app/src/server/app.ts": "1", "packages/db/migrations/0001_a.sql": "2" };

describe("isOwned", () => {
  it.each([
    ["apps/app/src/saas/routes.ts", true],
    ["apps/app/test/saas/images.test.ts", true],
    ["packages/config/src/features.ts", true],
    ["apps/web/public/favicon.svg", true],
    ["apps/web/src/content/blog/en/welcome.md", true],
    ["pnpm-lock.yaml", true],
    ["packages/config/src/vite.ts", false],
    ["apps/app/src/server/lib/saas-data.ts", false],
    ["scripts/new-saas.ts", false],
    ["docs/architecture.md", false],
  ])("%s: %s", (path, expected) => {
    expect(isOwned(path)).toBe(expected);
  });
});

describe("findChanges", () => {
  it("accepts the same common code, with files added elsewhere", () => {
    const current = {
      ...common,
      "apps/app/src/saas/images.ts": "9",
      "apps/web/src/pages/a.astro": "8",
    };
    expect(findChanges(common, current, {})).toEqual([]);
  });

  it("reports a file changed, deleted, or added among the common migrations", () => {
    const current = {
      "apps/app/src/server/app.ts": "changed",
      "packages/db/migrations/0002_mine.sql": "3",
    };
    expect(findChanges(common, current, {})).toEqual([
      "apps/app/src/server/app.ts: changed",
      "packages/db/migrations/0001_a.sql: deleted",
      "packages/db/migrations/0002_mine.sql: changed",
    ]);
  });

  it("accepts an exception only with its reason", () => {
    const path = "apps/app/src/server/app.ts";
    const current = { ...common, [path]: "changed" };
    expect(findChanges(common, current, { [path]: "Urgent repair of the sign-in" })).toEqual([]);
    expect(findChanges(common, current, { [path]: " " })).toHaveLength(1);
  });
});

describe("findUselessExceptions", () => {
  const path = "apps/app/src/server/app.ts";

  it("keeps the exception of a file that is still changed, deleted or added", () => {
    const current = { [path]: "changed", "packages/db/migrations/0002_mine.sql": "3" };
    const exceptions = {
      [path]: "Urgent",
      "packages/db/migrations/0001_a.sql": "Urgent",
      "packages/db/migrations/0002_mine.sql": "Urgent",
    };
    expect(findUselessExceptions(common, current, exceptions)).toEqual([]);
  });

  it("reports the exception of a file repaired by an update, or that is not common", () => {
    const exceptions = { [path]: "Urgent", "apps/app/src/saas/routes.ts": "Mine" };
    expect(findUselessExceptions(common, common, exceptions)).toEqual(Object.keys(exceptions));
  });
});

describe("release", () => {
  const changelog = "# Changelog\n\n## 1.2.0 (2027-01-01)\n";

  it("lists the common files only, sorted", () => {
    const staged = { "b.ts": "2", "apps/app/src/saas/routes.ts": "3", "a.ts": "1" };
    expect(JSON.stringify(createManifest("1.2.0", staged))).toBe(
      '{"version":"1.2.0","files":{"a.ts":"1","b.ts":"2"}}',
    );
  });

  it.each([
    ["a version with its notes", "1.2.0", "acme", null],
    ["a version without notes", "1.2.1", "acme", "CHANGELOG"],
    ["another format", "v1.2.0", "acme", "Usage"],
    ["a SaaS", "1.2.0", "my-saas", "Only the boilerplate"],
  ])("handles %s", (_, version, slug, expected) => {
    const error = getReleaseError(version, slug, changelog, []);
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });

  it("refuses a common file that is not staged, and ignores the ones of the SaaS", () => {
    const check = (drafts: string[]) => getReleaseError("1.2.0", "acme", changelog, drafts);
    expect(check(["README.md", "CHANGELOG.md"])).toBe(
      "Stage these files first, with git add: CHANGELOG.md",
    );
    expect(check(["README.md", "boilerplate.json"])).toBeNull();
  });
});
