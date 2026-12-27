import { defineConfig } from "drizzle-kit";

/** Generates SQL migrations. They are applied by `cf d1 migrations apply`, never by drizzle-kit. */
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema/*.ts",
  out: "./migrations",
});
