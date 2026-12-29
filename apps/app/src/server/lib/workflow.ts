import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { createDatabase } from "@repo/db";
import { reportError } from "./alerts.ts";

/**
 * Workflow whose failure reaches the admins: it is shown in the admin panel and sent with the next
 * alert. Write the job in `work`, as you would in the `run` of a `WorkflowEntrypoint`.
 */
export abstract class ReportedWorkflow<Params = unknown> extends WorkflowEntrypoint<Env, Params> {
  /** The job itself. What it throws ends the instance, after the retries of its steps. */
  protected abstract work(
    event: Readonly<WorkflowEvent<Params>>,
    step: WorkflowStep,
  ): Promise<unknown>;

  override async run(event: Readonly<WorkflowEvent<Params>>, step: WorkflowStep): Promise<unknown> {
    try {
      return await this.work(event, step);
    } catch (error) {
      // In a step, so that an instance that restarts here does not report it twice.
      await step.do("report the failure", () =>
        reportError(createDatabase(this.env.DB), error, {
          method: "WORKFLOW",
          route: event.workflowName,
        }),
      );
      throw error;
    }
  }
}
