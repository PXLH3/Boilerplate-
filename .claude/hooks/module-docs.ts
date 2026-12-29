import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { findPages, type ModulePage, readPages } from "../../scripts/module-docs.ts";

/** Tells if a file, given from the root of the repository, changes the index of the modules. */
export function affectsIndex(path: string): boolean {
  return /^(docs\/modules\/.+\.md|packages\/config\/src\/features\.ts)$/.test(path);
}

/** Tells the agent which page describes the file that it just changed, or that none does. */
export function getReminder(pages: ModulePage[], path: string): string | null {
  const names = findPages(pages, path).map((page) => page.path);
  if (names.length > 0) {
    return `${path} is described in ${names.join(" and ")}. Read that page if you have not. If your change makes it wrong or incomplete, correct it in the same commit.`;
  }
  return /^apps\/app\/src\/(server|saas\/server)\//.test(path)
    ? `No page of docs/modules describes ${path}, and the commit would be refused. Add it to the page of its module, or write a page for a new module. See docs/documentation.md.`
    : null;
}

/** Tells if something was not said yet in this session. It is remembered in the temporary folder. */
function isNews(sessionId: string, subject: string): boolean {
  const name = `module-docs ${sessionId} ${subject}`.replace(/[^\w-]+/g, "-");
  try {
    writeFileSync(join(tmpdir(), name), "", { flag: "wx" });
    return true;
  } catch {
    return false;
  }
}

/**
 * `PostToolUse` hook of Claude Code: keeps the documentation of the modules true. It writes the
 * index again when a page or a switch changes, and names once per session the page that describes
 * the changed code. The script writes the index itself, so this hook never triggers itself again.
 */
if (import.meta.main) {
  const call = JSON.parse(await text(process.stdin)) as {
    session_id?: string;
    tool_input?: { file_path?: unknown };
  };
  const file = call.tool_input?.file_path;
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const path = typeof file === "string" ? relative(root, file).replaceAll("\\", "/") : "";
  if (affectsIndex(path)) {
    const result = spawnSync("pnpm", ["docs:modules"], { cwd: root, encoding: "utf8" });
    if (result.status !== 0) {
      // Exit code 2 shows the message to the agent. The edit itself is kept.
      console.error(result.error?.message ?? result.stderr);
      process.exitCode = 2;
    }
  } else {
    const reminder = getReminder(await readPages(), path);
    const subject = reminder?.match(/docs\/modules\/\S+\.md/)?.[0] ?? basename(path);
    if (reminder && isNews(call.session_id ?? "", subject)) {
      console.log(
        JSON.stringify({
          hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: reminder },
        }),
      );
    }
  }
}
