import { getTableName, is } from "drizzle-orm";
import { type AnyD1Database, type DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import * as saasSchema from "../saas/schema.ts";
import * as commonSchema from "./schema/index.ts";

const schema = { ...commonSchema, ...saasSchema };

export type Database = DrizzleD1Database<typeof schema>;

/** Wraps a D1 binding with Drizzle, the common tables and the ones of this SaaS. */
export function createDatabase(binding: AnyD1Database): Database {
  return drizzle(binding, { schema });
}

/** Lists every table by its name in the database, the common ones and the ones of this SaaS. */
export function getTableNames(): string[] {
  return Object.values<unknown>(schema)
    .filter((value) => is(value, SQLiteTable))
    .map(getTableName);
}
