import { jurisdiction } from "@repo/config/commerce";
import { site } from "@repo/config/site";
import { expect, it, vi } from "vitest";
import { declareWorkflows } from "../workflows.config.ts";

vi.mock("../src/saas/workflow-settings.ts", () => ({
  saasWorkflows: { SendReport: { name: "send-report", schedules: "0 6 * * *" } },
}));

it("declares each Workflow with its own name, region and retention", () => {
  const defaultRetention = { successRetention: "3 days", errorRetention: "3 days" };
  expect(declareWorkflows("production")).toMatchObject({
    BackupFiles: { name: `${site.slug}-backup-files-production`, schedules: "30 1 * * *" },
    SendReport: {
      type: "workflow",
      name: `${site.slug}-send-report-production`,
      schedules: "0 6 * * *",
      defaultRetention,
      jurisdiction,
    },
  });
  // The local copy of Workflows has no region.
  expect(declareWorkflows("local").SendReport).not.toHaveProperty("jurisdiction");
});
