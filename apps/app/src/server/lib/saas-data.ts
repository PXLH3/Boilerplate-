import type { Database } from "@repo/db";
import * as saasSchema from "@repo/db/saas";
import { type Column, eq, getTableColumns, getTableName, inArray, is, or } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";

/** Every table of this SaaS, found in its schema so that none can be forgotten. */
export const saasTables: SQLiteTable[] = Object.values<unknown>(saasSchema).filter((value) =>
  is(value, SQLiteTable),
);

/** Finds a column by its name in the database, whatever its name in the code. */
function findColumn(table: SQLiteTable, name: string): Column | undefined {
  return Object.values(getTableColumns(table)).find((column) => column.name === name);
}

/**
 * Reads the personal data of a user in the tables of this SaaS, one list per table: the rows of
 * the organizations that they own, and the ones they created when the table has a `created_by`.
 * Throws when a table has no `organization_id`, because its data would be left out in silence.
 */
export async function exportSaasData(
  db: Database,
  userId: string,
  ownedIds: string[],
  tables = saasTables,
): Promise<Record<string, unknown[]>> {
  const data: Record<string, unknown[]> = {};
  for (const table of tables) {
    const name = getTableName(table);
    const organizationId = findColumn(table, "organization_id");
    const createdBy = findColumn(table, "created_by");
    if (!organizationId) throw new Error(`The table ${name} has no organization_id`);
    data[name] = await db
      .select()
      .from(table)
      .where(or(inArray(organizationId, ownedIds), createdBy ? eq(createdBy, userId) : undefined));
  }
  return data;
}
