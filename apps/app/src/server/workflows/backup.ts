import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { createDatabase } from "@repo/db";
import { backupRun } from "@repo/db/schema";
import { backupPage, purgeBackups, restorePage, toDay } from "../lib/backup.ts";
import { ReportedWorkflow } from "../lib/workflow.ts";

/** Far more than a SaaS of this size needs. Stops a loop that would never end. */
const maxPages = 5000;

/** Copying a page of large files takes time. A failed one is done again, without what is copied. */
const patient = { timeout: "15 minutes" } as const;

/**
 * Copies the files of the customers to a second bucket, each night. What a long first copy could
 * not finish is taken up the next night.
 */
export class BackupFiles extends ReportedWorkflow {
  protected override async work(event: Readonly<WorkflowEvent<unknown>>, step: WorkflowStep) {
    const day = toDay(event.timestamp);
    const total = { files: 0, bytes: 0, copied: 0 };
    let after: string | null = "";
    for (let number = 1; after !== null; number++) {
      if (number > maxPages) throw new Error("The backup has too many pages");
      const start: string = after;
      const page = await step.do(`copy page ${number}`, patient, () =>
        backupPage(this.env, day, start),
      );
      total.files += page.files;
      total.bytes += page.bytes;
      total.copied += page.copied;
      after = page.after;
    }
    await step.do("erase the old copies", patient, () =>
      purgeBackups(this.env.BACKUPS, event.timestamp),
    );
    await step.do("save the result", async () => {
      const result = { ...total, finishedAt: new Date() };
      await createDatabase(this.env.DB)
        .insert(backupRun)
        .values({ day, ...result })
        .onConflictDoUpdate({ target: backupRun.day, set: result });
    });
    return total;
  }
}

/**
 * Puts back the files that lost their content, after an accident. Started by hand, as explained in
 * `docs/restore.md`. Its result tells how many files were restored, and how many have no copy.
 */
export class RestoreFiles extends ReportedWorkflow {
  protected override async work(_event: Readonly<WorkflowEvent<unknown>>, step: WorkflowStep) {
    const total = { restored: 0, missing: 0 };
    let after: string | null = "";
    for (let number = 1; after !== null; number++) {
      if (number > maxPages) throw new Error("The restoration has too many pages");
      const start: string = after;
      const page = await step.do(`restore page ${number}`, patient, () =>
        restorePage(this.env, createDatabase(this.env.DB), start),
      );
      total.restored += page.restored;
      total.missing += page.missing;
      after = page.after;
    }
    return total;
  }
}
