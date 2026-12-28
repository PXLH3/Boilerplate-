import { type AnyD1Database, type DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import * as saasSchema from "../saas/schema.ts";
import * as commonSchema from "./schema/index.ts";

const schema = { ...commonSchema, ...saasSchema };

export type Database = DrizzleD1Database<typeof schema>;

/** Wraps a D1 binding with Drizzle, the common tables and the ones of this SaaS. */
export function createDatabase(binding: AnyD1Database): Database {
  return drizzle(binding, { schema });
}
