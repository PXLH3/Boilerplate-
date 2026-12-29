import { getTableNames } from "@repo/db";
import { describe, expect, it } from "vitest";
import { findPages, findProblems, type Project, parsePage, renderIndex } from "./module-docs.ts";

const source = `---

summary: Stores the files.
features: scan
routes: /api/files
tables: file
code: server/files.ts, server/files/
---
# Files

Text.
`;
const page = parsePage("docs/modules/files.md", source);
const project: Project = {
  features: { scan: false },
  routes: ["/api/files", "/api/files/{id}"],
  tables: ["file"],
  serverFiles: ["server/files.ts", "server/files/scan.ts"],
  exists: () => true,
};

describe("parsePage", () => {
  it("reads the title and the header", () => {
    expect(page).toEqual({
      path: "docs/modules/files.md",
      title: "Files",
      summary: "Stores the files.",
      features: ["scan"],
      routes: ["/api/files"],
      tables: ["file"],
      code: ["server/files.ts", "server/files/"],
    });
  });

  it.each([
    ["no header", "# Files\n", "needs a header"],
    ["no title", "---\nsummary: A.\n---\nText.\n", "# title"],
    ["no summary", "---\ntables: file\n---\n# Files\n", "no summary"],
    [
      "an unknown list",
      "---\nsummary: A.\ntable: file\n---\n# Files\n",
      "not understood: table: file",
    ],
    [
      "a list on several lines",
      "---\nsummary: A.\ntables:\n  - file\n---\n# Files\n",
      "not understood: tables:",
    ],
  ])("refuses a page with %s", (_, text, message) => {
    expect(() => parsePage("docs/modules/files.md", text)).toThrow(message);
  });
});

describe("findProblems", () => {
  it("accepts pages that explain everything", () => {
    expect(findProblems([page], project)).toEqual([]);
  });

  it("names each new part of the code that no page explains", () => {
    const changed = {
      ...project,
      features: { scan: false, chat: true },
      // Only a whole part of an address counts.
      routes: ["/api/files", "/api/files-old"],
      tables: ["file", "chat"],
      serverFiles: ["server/chat.ts"],
    };
    expect(findProblems([page], changed)).toEqual([
      "chat: no page has it in its features",
      "/api/files-old: no page has it in its routes",
      "chat: no page has it in its tables",
      "server/chat.ts: no page has it in its code",
    ]);
  });

  it("names what a page describes and that is gone", () => {
    const empty = { features: {}, routes: [], tables: [], serverFiles: [], exists: () => false };
    expect(findProblems([page], empty)).toEqual([
      "docs/modules/files.md: scan does not exist in the features",
      "docs/modules/files.md: /api/files does not exist in the routes",
      "docs/modules/files.md: file does not exist in the tables",
      "docs/modules/files.md: server/files.ts does not exist",
      "docs/modules/files.md: server/files/ does not exist",
    ]);
  });

  it("refuses two pages for the same table", () => {
    const copy = { ...page, path: "docs/modules/copy.md", features: [], routes: [] };
    expect(findProblems([page, copy], project)).toEqual([
      "docs/modules/copy.md: file is already in docs/modules/files.md",
    ]);
  });
});

it("reads the names of the tables from the schema", () => {
  expect(getTableNames()).toEqual(expect.arrayContaining(["user", "sales_order"]));
});

it("finds the page of a file, or of any file of a folder", () => {
  expect(findPages([page], "server/files/scan.ts")).toEqual([page]);
  expect(findPages([page], "server/files.test.ts")).toEqual([]);
});

it("writes the index with the state of each module, and the ones of the SaaS apart", () => {
  const own = parsePage(
    "docs/modules/saas/models.md",
    "---\nsummary: Makes the models.\n---\n# 3D models\n",
  );
  const index = renderIndex([page, own], { scan: false });
  expect(index).toContain("- [Files](../modules/files.md) (`scan` is off): Stores the files.");
  expect(index).toMatch(
    /## Of this SaaS only\n\n- \[3D models\]\(..\/modules\/saas\/models.md\): Makes the models.\n$/,
  );
  expect(renderIndex([page], { scan: true })).not.toContain("SaaS only");
});
