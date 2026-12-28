import { env } from "cloudflare:workers";
import { organization, user } from "@repo/db/schema";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { beforeAll, describe, expect, it } from "vitest";
import { exportSaasData, saasTables } from "../src/server/lib/saas-data.ts";
import { createUser, db, password } from "./helpers.ts";
import { findTableProblems } from "./saas-tables.ts";

/** Table that a SaaS could add. Its name must stay free for the tests. */
const example = sqliteTable("saas_test_only", {
  id: integer("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  prompt: text("prompt").notNull(),
});

describe("tables of this SaaS", () => {
  it("are all exported and deleted with an account", () => {
    expect(saasTables.flatMap(findTableProblems)).toEqual([]);
  });
});

describe("rules of a SaaS table", () => {
  it("accepts a table that follows them", () => {
    expect(findTableProblems(example)).toEqual([]);
  });

  it("refuses data that an account would leave behind", () => {
    const forgotten = sqliteTable("saas_note", { id: integer("id").primaryKey() });
    expect(findTableProblems(forgotten)).toEqual([expect.stringContaining("organization_id")]);
    const kept = sqliteTable("saas_note", {
      organizationId: text("organization_id").references(() => organization.id),
    });
    expect(findTableProblems(kept)).toEqual([expect.stringContaining("cascade")]);
  });

  it("refuses a common name, and a link that blocks the deletion of a user", () => {
    const note = sqliteTable("note", {
      organizationId: text("organization_id").references(() => organization.id, {
        onDelete: "cascade",
      }),
      createdBy: text("created_by").references(() => user.id),
    });
    expect(findTableProblems(note)).toEqual([
      expect.stringContaining("saas_"),
      expect.stringContaining("created_by"),
    ]);
  });
});

describe("personal data of a SaaS table", () => {
  beforeAll(async () => {
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS saas_test_only (id integer PRIMARY KEY, organization_id text NOT NULL
       REFERENCES organization(id) ON DELETE CASCADE, created_by text REFERENCES user(id)
       ON DELETE SET NULL, prompt text NOT NULL)`,
    ).run();
  });

  it("exports the rows of the user only, then deletes them with the account", async () => {
    const [person, other] = [await createUser(), await createUser()];
    const add = (organizationId: string, createdBy: string | null, prompt: string) =>
      db.insert(example).values({ organizationId, createdBy, prompt });
    await add(person.organizationId, null, "owned");
    await add(other.organizationId, person.id, "created in a team");
    await add(other.organizationId, other.id, "of someone else");

    const exported = () => exportSaasData(db, person.id, [person.organizationId], [example]);
    expect(await exported()).toMatchObject({
      saas_test_only: [{ prompt: "owned" }, { prompt: "created in a team" }],
    });
    await person.browser.ok("DELETE", "/api/account", { password });
    const left = await db.select().from(example).orderBy(example.id);
    expect(left).toMatchObject([
      { prompt: "created in a team", createdBy: null },
      { prompt: "of someone else", createdBy: other.id },
    ]);
  });

  it("stops rather than forgetting a table without organization", async () => {
    const forgotten = sqliteTable("saas_note", { id: integer("id").primaryKey() });
    await expect(exportSaasData(db, "user", [], [forgotten])).rejects.toThrow("saas_note");
  });
});
