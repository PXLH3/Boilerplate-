import { expect, it } from "vitest";
import { affectsContract } from "./regen-openapi.ts";

it.each([
  ["/repo/apps/app/src/server/routes/tickets.ts", true],
  ["/repo/apps/app/src/server/routes/admin/kpis.ts", true],
  ["/repo/apps/app/src/server/app.ts", true],
  ["C:\\repo\\apps\\app\\src\\server\\routes\\files.ts", true],
  ["/repo/apps/app/src/saas/routes.ts", true],
  ["/repo/apps/app/src/saas/client/pages.ts", false],
  ["/repo/apps/app/src/server/lib/email.ts", false],
  ["/repo/apps/app/src/client/routes/login.tsx", false],
  ["/repo/docs/generated/openapi.json", false],
])("%s: %s", (path, expected) => {
  expect(affectsContract(path)).toBe(expected);
});
