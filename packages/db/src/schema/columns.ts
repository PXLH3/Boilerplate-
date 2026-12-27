import { integer, text } from "drizzle-orm/sqlite-core";

/** Random text primary key, like the ones of Better Auth. */
export const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/** Date stored as milliseconds, like the tables of Better Auth. */
export const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

/** Creation date, set by the server. */
export const createdAt = () =>
  timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date());
