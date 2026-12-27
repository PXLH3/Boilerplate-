import { type AnyD1Database, type DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import * as schema from "./schema/index.ts";

export type Database = DrizzleD1Database<typeof schema>;

/** Wraps a D1 binding with Drizzle and the full schema. */
export function createDatabase(binding: AnyD1Database): Database {
  return drizzle(binding, { schema });
}
