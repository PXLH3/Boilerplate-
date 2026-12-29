import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const standIns = fileURLToPath(new URL("./cloudflare-modules.ts", import.meta.url));

it("lets Node load the code of a Workflow", () => {
  const code = `
    import { exports, WorkflowEntrypoint } from "cloudflare:workers";
    import { NonRetryableError } from "cloudflare:workflows";
    class Job extends WorkflowEntrypoint {}
    console.log(typeof Job, typeof exports, new NonRetryableError("stop").message);`;
  const run = (...options: string[]) =>
    execFileSync(process.execPath, [...options, "--input-type=module", "--eval", code], {
      encoding: "utf8",
      stdio: "pipe",
    });
  expect(run("--import", standIns)).toBe("function object stop\n");
  // Without them, Node refuses these modules.
  expect(() => run()).toThrow("ERR_UNSUPPORTED_ESM_URL_SCHEME");
});
