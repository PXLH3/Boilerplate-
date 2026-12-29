import type { WorkflowExportOptions } from "cf/config";

/**
 * Settings of the Workflows of this SaaS, by the name of their class in `workflows.ts`. For example
 * `SendReport: { name: "send-report", schedules: "0 6 * * *" }`, where `schedules` is only for a
 * regular job. `apps/app/workflows.config.ts` completes the name, and sets where the data stays and
 * for how long. This file is apart from the classes because Node reads it, and cannot load them.
 */
export const saasWorkflows: Record<string, Omit<WorkflowExportOptions, "jurisdiction">> = {};
