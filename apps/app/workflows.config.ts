import { jurisdiction } from "@repo/config/commerce";
import { type Environment, site } from "@repo/config/site";
import { exports } from "cf/config";
import { saasWorkflows } from "./src/saas/workflow-settings.ts";

/** Finished instances are erased after this time: their steps can hold personal data. */
const retention = "3 days";

/** Full name of a Workflow. It has to be unique in the Cloudflare account. */
export function getWorkflowName(name: string, environment: Environment): string {
  return `${site.slug}-${name}-${environment}`;
}

/**
 * Declares the Workflows of the SaaS for `cloudflare.config.ts`. They run and keep their data in
 * the same region as the database, which cannot change once they are created.
 */
export function declareWorkflows(environment: Environment) {
  return Object.fromEntries(
    Object.entries(saasWorkflows).map(([className, settings]) => [
      className,
      exports.workflow({
        defaultRetention: { successRetention: retention, errorRetention: retention },
        ...settings,
        name: getWorkflowName(settings.name, environment),
        ...(environment !== "local" && { jurisdiction }),
      }),
    ]),
  );
}
