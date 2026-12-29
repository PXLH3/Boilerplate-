import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { features } from "@repo/config/features";
import { getTableNames } from "@repo/db";

/** Page of `docs/modules`: what a module is, and what of the code belongs to it. */
export interface ModulePage {
  /** From the root of the repository, such as `docs/modules/files.md`. */
  path: string;
  title: string;
  summary: string;
  /** Switches of `features.ts`. */
  features: string[];
  /** Starts of API addresses. The longest one that fits an address owns it. */
  routes: string[];
  tables: string[];
  /** Files, or folders that end with a slash. */
  code: string[];
}

/** What the code really holds, compared with the pages. */
export interface Project {
  features: Record<string, boolean>;
  routes: string[];
  tables: string[];
  /** Files of the server, which all belong to a module. */
  serverFiles: string[];
  exists: (path: string) => boolean;
}

const lists = ["features", "routes", "tables", "code"] as const;
const root = fileURLToPath(new URL("..", import.meta.url));
const pagesFolder = "docs/modules/";
const indexPath = "docs/generated/modules.md";
/** Every file of these folders belongs to a module, so that a new one cannot stay unexplained. */
const serverFolders = ["apps/app/src/server/", "apps/app/src/saas/server/"];

/**
 * Reads a page: a title, and a header with `summary` and what the module owns, separated by
 * commas. Throws a sentence that names the page when it is not written this way.
 */
export function parsePage(path: string, source: string): ModulePage {
  const [, header, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const title = body?.match(/^# (.+)$/m)?.[1]?.trim();
  if (!header || !title) throw new Error(`${path}: it needs a header between --- and a # title`);

  const page: ModulePage = {
    path,
    title,
    summary: "",
    features: [],
    routes: [],
    tables: [],
    code: [],
  };
  // The formatter adds an empty line at the top of the header.
  for (const line of header.trim().split("\n")) {
    const [, key, value = ""] = line.match(/^(\w+): (.+)$/) ?? [];
    const list = lists.find((name) => name === key);
    if (key === "summary") page.summary = value.trim();
    else if (list) page[list] = value.split(",").map((item) => item.trim());
    else throw new Error(`${path}: this line of the header is not understood: ${line}`);
  }
  if (!page.summary) throw new Error(`${path}: the header has no summary`);
  return page;
}

/** Tells if a declared address or path covers a real one. */
const covers = (declared: string, real: string) =>
  real === declared || real.startsWith(declared.endsWith("/") ? declared : `${declared}/`);

/** Lists the pages that describe a file, given from the root of the repository. */
export function findPages(pages: ModulePage[], file: string): ModulePage[] {
  return pages.filter(({ code }) => code.some((declared) => covers(declared, file)));
}

/**
 * Compares the pages with the code, and returns one sentence per problem: a part of the code that
 * no page explains, or a page about something that is gone.
 */
export function findProblems(pages: ModulePage[], project: Project): string[] {
  const problems: string[] = [];
  const real = {
    features: Object.keys(project.features),
    routes: project.routes,
    tables: project.tables,
  };
  for (const name of ["features", "routes", "tables"] as const) {
    const owners = new Map<string, string>();
    for (const page of pages) {
      for (const declared of page[name]) {
        const other = owners.get(declared);
        if (other) problems.push(`${page.path}: ${declared} is already in ${other}`);
        owners.set(declared, page.path);
        const isReal = real[name].some((value) =>
          name === "routes" ? covers(declared, value) : value === declared,
        );
        if (!isReal) problems.push(`${page.path}: ${declared} does not exist in the ${name}`);
      }
    }
    for (const value of real[name]) {
      const isExplained =
        name === "routes"
          ? [...owners.keys()].some((declared) => covers(declared, value))
          : owners.has(value);
      if (!isExplained) problems.push(`${value}: no page has it in its ${name}`);
    }
  }
  for (const { path, code } of pages) {
    for (const file of code) {
      if (!project.exists(file)) problems.push(`${path}: ${file} does not exist`);
    }
  }
  for (const file of project.serverFiles) {
    if (findPages(pages, file).length === 0) problems.push(`${file}: no page has it in its code`);
  }
  return problems;
}

/**
 * Writes the index that agents read at the start of each session. It holds no date and no version:
 * the same modules always give the same text, so it stays in the prompt cache.
 */
export function renderIndex(pages: ModulePage[], features: Record<string, boolean>): string {
  const describe = ({ path, title, summary, features: switches }: ModulePage) => {
    const states = switches.map((name) => `\`${name}\` is ${features[name] ? "on" : "off"}`);
    const state = states.length > 0 ? ` (${states.join(", ")})` : "";
    return `- [${title}](../${path.slice("docs/".length)})${state}: ${summary}`;
  };
  const isOwn = ({ path }: ModulePage) => path.startsWith(`${pagesFolder}saas/`);
  const own = pages.filter(isOwn);
  return `${[
    "# Modules",
    "",
    "<!-- Generated by `pnpm docs:modules` from the headers of `docs/modules`. Do not edit it. -->",
    "",
    "Each page tells how one part works, what it owns in the code and its limits.",
    "",
    ...pages.filter((page) => !isOwn(page)).map(describe),
    ...(own.length > 0 ? ["", "## Of this SaaS only", "", ...own.map(describe)] : []),
  ].join("\n")}\n`;
}

/** Lists the files of a folder and of its subfolders, sorted, or nothing when it is missing. */
async function listFiles(folder: string): Promise<string[]> {
  if (!existsSync(root + folder)) return [];
  const entries = await readdir(root + folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .sort();
}

/** Reads every page, sorted by address. */
export async function readPages(): Promise<ModulePage[]> {
  const paths = (await listFiles(pagesFolder)).filter((path) => path.endsWith(".md"));
  return Promise.all(
    paths.map(async (path) => parsePage(path, await readFile(root + path, "utf8"))),
  );
}

/** Reads what the pages must explain: the switches, the API contract, the tables and the server. */
async function readProject(): Promise<Project> {
  const [contract, ...folders] = await Promise.all([
    readFile(`${root}docs/generated/openapi.json`, "utf8"),
    ...serverFolders.map(listFiles),
  ]);
  return {
    features,
    routes: Object.keys((JSON.parse(contract) as { paths: object }).paths),
    tables: getTableNames(),
    serverFiles: folders.flat(),
    exists: (path) => existsSync(root + path),
  };
}

/** Writes the index and lists what the pages miss. With `--check`, writes nothing. */
if (import.meta.main) {
  const pages = await readPages();
  const project = await readProject();
  const index = renderIndex(pages, project.features);
  const problems = findProblems(pages, project);
  if (process.argv.includes("--check")) {
    const written = await readFile(root + indexPath, "utf8").catch(() => "");
    if (written !== index) problems.push(`${indexPath} is out of date. Run: pnpm docs:modules`);
  } else {
    await mkdir(new URL("../docs/generated/", import.meta.url), { recursive: true });
    await writeFile(root + indexPath, index);
  }
  if (problems.length > 0) {
    console.error(`The documentation of the modules is not complete:

${problems.join("\n")}

Each module has a page in docs/modules, or in docs/modules/saas for what belongs to one SaaS.
See docs/documentation.md.`);
    process.exitCode = 1;
  } else {
    console.log(`${indexPath} lists ${pages.length} modules.`);
  }
}
