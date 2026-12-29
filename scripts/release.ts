import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { site } from "@repo/config/site";
import { type FileList, isOwned, type Manifest, readStagedFiles } from "./common-code.ts";

/** Slug of the boilerplate. `pnpm new-saas` replaces it, which turns a copy into a SaaS. */
export const boilerplateSlug = "acme";

/**
 * Returns the reason why a version cannot be released, or null when it can. `drafts` are the files
 * changed since they were staged.
 */
export function getReleaseError(
  version: string,
  slug: string,
  changelog: string,
  drafts: string[],
): string | null {
  if (slug !== boilerplateSlug) return "Only the boilerplate has releases, not a SaaS.";
  if (!/^\d+\.\d+\.\d+$/.test(version)) return "Usage: pnpm release 1.2.3";
  if (!changelog.split("\n").some((line) => line.startsWith(`## ${version} `))) {
    return `CHANGELOG.md has no "## ${version}" section, which tells each SaaS what to do.`;
  }
  // `boilerplate.json` lists the staged files: a draft would make every SaaS look modified.
  const unstaged = drafts.filter((path) => !isOwned(path));
  if (unstaged.length > 0) return `Stage these files first, with git add: ${unstaged.join(", ")}`;
  return null;
}

/** Lists the common files of a version, sorted, so that two versions are easy to compare. */
export function createManifest(version: string, staged: FileList): Manifest {
  const files = Object.entries(staged)
    .filter(([path]) => !isOwned(path))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return { version, files: Object.fromEntries(files) };
}

/** Lists the files whose content differs from what is staged. A new file must be staged too. */
function readDrafts(): string[] {
  const options = ["--modified", "--deleted", "--others", "--exclude-standard", "-z"];
  const output = execFileSync("git", ["ls-files", ...options], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
  });
  return [...new Set(output.split("\0").filter(Boolean))];
}

/** Writes `boilerplate.json` from the staged files. */
if (import.meta.main) {
  const version = process.argv[2] ?? "";
  const changelog = await readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const error = getReleaseError(version, site.slug, changelog, readDrafts());
  if (error) {
    console.error(error);
    process.exitCode = 1;
  } else {
    const manifest = createManifest(version, readStagedFiles());
    const output = new URL("../boilerplate.json", import.meta.url);
    await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`Next: git add boilerplate.json, commit, then git tag v${version}.`);
  }
}
