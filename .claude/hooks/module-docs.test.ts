import { describe, expect, it } from "vitest";
import { parsePage } from "../../scripts/module-docs.ts";
import { affectsIndex, getReminder } from "./module-docs.ts";

it.each([
  ["docs/modules/files.md", true],
  ["docs/modules/saas/models.md", true],
  ["packages/config/src/features.ts", true],
  ["docs/architecture.md", false],
  ["docs/generated/modules.md", false],
])("%s: %s", (path, expected) => {
  expect(affectsIndex(path)).toBe(expected);
});

describe("getReminder", () => {
  const file = "apps/app/src/server/lib/storage.ts";
  const page = parsePage(
    "docs/modules/files.md",
    `---\nsummary: Stores the files.\ncode: ${file}\n---\n# Files\n`,
  );

  it("names the page that describes the changed file", () => {
    expect(getReminder([page], file)).toContain("described in docs/modules/files.md");
  });

  it("asks for a page when a file of the server has none", () => {
    expect(getReminder([page], "apps/app/src/server/lib/chat.ts")).toContain("No page");
    expect(getReminder([page], "apps/app/src/saas/server/chat.ts")).toContain("No page");
  });

  it("says nothing about the other files", () => {
    expect(getReminder([page], "apps/app/test/chat.test.ts")).toBeNull();
    expect(getReminder([page], "../elsewhere/server/chat.ts")).toBeNull();
  });
});
