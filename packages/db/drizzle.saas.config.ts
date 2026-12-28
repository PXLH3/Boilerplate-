import { defineConfig } from "drizzle-kit";

/** Same as `drizzle.config.ts`, for the tables of this SaaS. They have their own numbering. */
export default defineConfig({
  dialect: "sqlite",
  schema: "./saas/schema.ts",
  out: "./saas/migrations",
});
