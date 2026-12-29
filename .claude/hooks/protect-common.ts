import { relative } from "node:path";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { site } from "@repo/config/site";
import { isAccepted, isProtected, type Manifest, readRootJson } from "../../scripts/common-code.ts";
import { boilerplateSlug } from "../../scripts/release.ts";

/** Explains why a SaaS must not edit a file, or returns null when it can. */
export function getRefusal(
  path: string,
  { version, files }: Manifest,
  exceptions: Record<string, unknown>,
): string | null {
  if (!isProtected(path, files) || isAccepted(path, exceptions)) return null;
  return `${path} is common to every SaaS: it comes from version ${version} of the boilerplate, and the commit would be refused. If it has a bug, or lacks something that another SaaS could use, propose to the user to change it in the boilerplate, with a test and a new version, then to merge that version here. If only this SaaS needs it, use a \`saas\` folder. For an urgent repair that the user approved, first add the file and the reason to boilerplate-exceptions.json. See docs/update-a-saas.md.`;
}

/**
 * `PreToolUse` hook of Claude Code: refuses to edit the common code in a SaaS, before any work is
 * lost. A file changed by a shell command is not seen here, but `pnpm common:check` sees it.
 */
if (import.meta.main && site.slug !== boilerplateSlug) {
  const call = JSON.parse(await text(process.stdin)) as { tool_input?: { file_path?: unknown } };
  const file = call.tool_input?.file_path;
  if (typeof file === "string") {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const refusal = getRefusal(
      relative(root, file).replaceAll("\\", "/"),
      await readRootJson<Manifest>("boilerplate.json"),
      await readRootJson<Record<string, unknown>>("boilerplate-exceptions.json"),
    );
    if (refusal) {
      console.log(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: refusal,
          },
        }),
      );
    }
  }
}
