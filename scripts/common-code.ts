import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** Blob ID of each file of a version, by path. */
export type FileList = Record<string, string>;

/** Content of `boilerplate.json`: the common files of the last version of the boilerplate. */
export interface Manifest {
  version: string;
  files: FileList;
}

/** Files that each SaaS changes freely. Everything else is common to all of them. */
const ownedPatterns = [
  /(^|\/)saas\//,
  /^packages\/config\/src\/(activation|commerce|features|plans|site)\.ts$/,
  /^apps\/(app|web)\/public\//,
  /^apps\/web\/src\/content\//,
  /^apps\/app\/\.dev\.vars\.example$/,
  // Dependencies, and what is generated from the code of the SaaS.
  /(^|\/)package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^docs\/generated\//,
  /^(README\.md|LICENSE|boilerplate\.json|boilerplate-exceptions\.json)$/,
];

/** Folders where a new file would break the next update, even without changing another one. */
const closedFolders = ["packages/db/migrations/"];

/** Tells if a file belongs to the SaaS rather than to the boilerplate. */
export function isOwned(path: string): boolean {
  return ownedPatterns.some((pattern) => pattern.test(path));
}

/**
 * Compares the files of a SaaS with the common files of its boilerplate version, and returns one
 * sentence per file changed, deleted, or added where it must not be. `exceptions` gives the reason
 * of each accepted change, by path.
 */
export function findChanges(
  common: FileList,
  current: FileList,
  exceptions: Record<string, unknown>,
): string[] {
  const isAccepted = (path: string) => {
    const reason = exceptions[path];
    return typeof reason === "string" && reason.trim() !== "";
  };
  const changed = Object.keys(common).filter((path) => current[path] !== common[path]);
  const added = Object.keys(current).filter(
    (path) => !(path in common) && closedFolders.some((folder) => path.startsWith(folder)),
  );
  return [...changed, ...added]
    .filter((path) => !isAccepted(path))
    .map((path) => `${path}: ${path in current ? "changed" : "deleted"}`)
    .sort();
}

/** Reads the staged files of the repository: what the next commit holds, not the drafts. */
export function readStagedFiles(): FileList {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const output = execFileSync("git", ["ls-files", "--stage", "-z"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  // Each entry is `<mode> <blob> <stage>\t<path>`.
  const entries = output.split("\0").filter(Boolean);
  return Object.fromEntries(
    entries.map((entry) => {
      const [details = "", path = ""] = entry.split("\t");
      return [path, details.split(" ")[1] ?? ""];
    }),
  );
}

/** Reads a JSON file at the root of the repository. */
export async function readRootJson<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(new URL(`../${name}`, import.meta.url), "utf8")) as T;
}
