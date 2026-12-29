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

/** Tells if a SaaS must leave a file alone: a common one, or any file of a closed folder. */
export function isProtected(path: string, common: FileList): boolean {
  return Object.hasOwn(common, path) || closedFolders.some((folder) => path.startsWith(folder));
}

/** Tells if the change of a common file was accepted, which takes a reason. */
export function isAccepted(path: string, exceptions: Record<string, unknown>): boolean {
  const reason = exceptions[path];
  return typeof reason === "string" && reason.trim() !== "";
}

/** Lists the protected files that a SaaS changed, deleted or added. */
function listDifferences(common: FileList, current: FileList): string[] {
  const paths = new Set([...Object.keys(common), ...Object.keys(current)]);
  return [...paths]
    .filter((path) => isProtected(path, common) && current[path] !== common[path])
    .sort();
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
  return listDifferences(common, current)
    .filter((path) => !isAccepted(path, exceptions))
    .map((path) => `${path}: ${path in current ? "changed" : "deleted"}`);
}

/**
 * Lists the exceptions of files that are not changed any more, usually since an update brought
 * the repair. Left there, they would accept any later change without a word.
 */
export function findUselessExceptions(
  common: FileList,
  current: FileList,
  exceptions: Record<string, unknown>,
): string[] {
  const differences = listDifferences(common, current);
  return Object.keys(exceptions).filter((path) => !differences.includes(path));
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
