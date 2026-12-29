import { mkdir, readFile, writeFile } from "node:fs/promises";
import { site } from "@repo/config/site";
import "./cloudflare-modules.ts";

const output = new URL("../docs/generated/openapi.json", import.meta.url);

/** The part of the Hono app that this script needs. */
interface AppModule {
  app: { getOpenAPI31Document(config: object): object };
}

/** Builds the API contract from the Zod schemas of the routes. */
async function buildDocument(): Promise<string> {
  // The path is not a literal on purpose: the server is type checked with the Workers types,
  // which conflict with the Node types of this folder.
  const path: string = "../apps/app/src/server/app.ts";
  const { app } = (await import(path)) as AppModule;
  const document = app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: { title: `${site.name} API`, version: "1.0.0" },
  });
  return `${JSON.stringify(document, null, 2)}\n`;
}

/** Writes the contract, or with `--check` fails when the committed file is out of date. */
if (import.meta.main) {
  const document = await buildDocument();
  if (process.argv.includes("--check")) {
    const committed = await readFile(output, "utf8").catch(() => "");
    if (committed !== document) {
      console.error("docs/generated/openapi.json is out of date. Run: pnpm openapi");
      process.exitCode = 1;
    }
  } else {
    await mkdir(new URL(".", output), { recursive: true });
    await writeFile(output, document);
  }
}
