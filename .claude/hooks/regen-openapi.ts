import { spawnSync } from "node:child_process";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";

/** Tells if a file can change the API contract. */
export function affectsContract(path: string): boolean {
  return /\/apps\/app\/src\/(server\/(app\.ts|lib\/(errors|router)\.ts|routes\/.+\.ts)|saas\/[^/]+\.ts)$/.test(
    path.replaceAll("\\", "/"),
  );
}

/**
 * `PostToolUse` hook of Claude Code: regenerates `docs/generated/openapi.json` when a route
 * changes. The script writes the file itself, so this hook never triggers itself again.
 */
if (import.meta.main) {
  const call = JSON.parse(await text(process.stdin)) as { tool_input?: { file_path?: unknown } };
  const path = call.tool_input?.file_path;
  if (typeof path === "string" && affectsContract(path)) {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const result = spawnSync("pnpm", ["openapi"], { cwd: root, encoding: "utf8" });
    if (result.status !== 0) {
      // Exit code 2 shows the message to the agent. The edit itself is kept.
      console.error(`The API contract was not regenerated. Run pnpm openapi once fixed.
${result.error?.message ?? result.stderr}`);
      process.exitCode = 2;
    }
  }
}
