import { expect, it } from "vitest";
import { getRefusal } from "./protect-common.ts";

const manifest = {
  version: "1.2.0",
  files: { "apps/app/src/server/app.ts": "1", "apps/app/src/server/lib/stripe.ts": "2" },
};
const exceptions = { "apps/app/src/server/lib/stripe.ts": "Webhook repair, waiting for 1.2.1" };

it.each([
  ["a common file", "apps/app/src/server/app.ts", true],
  ["a new common migration", "packages/db/migrations/0009_mine.sql", true],
  ["an accepted urgent repair", "apps/app/src/server/lib/stripe.ts", false],
  ["the code of the SaaS", "apps/app/src/saas/routes.ts", false],
  ["a new file elsewhere", "apps/web/src/pages/about.astro", false],
  ["the same file in another repository", "../boilerplate/apps/app/src/server/app.ts", false],
])("%s", (_, path, isRefused) => {
  expect(getRefusal(path, manifest, exceptions) !== null).toBe(isRefused);
});
