import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { jurisdiction } from "@repo/config/commerce";
import { type Environment, site } from "@repo/config/site";

type RemoteEnvironment = Exclude<Environment, "local">;

/** Runs a `cf` command and returns what it prints. */
export type RunCf = (args: string[]) => Promise<string>;

/** Runs the `cf` CLI of the app, without a shell. */
const runCf: RunCf = async (args) => {
  const cwd = fileURLToPath(new URL("../apps/app", import.meta.url));
  const { stdout } = await promisify(execFile)("node_modules/.bin/cf", args, { cwd });
  return stdout;
};

/** Finds the ID of a database by its exact name. `--name` alone also returns similar names. */
async function findDatabaseId(run: RunCf, name: string): Promise<string | undefined> {
  const databases = JSON.parse(await run(["d1", "list", "--name", name])) as {
    name: string;
    uuid: string;
  }[];
  return databases.find((database) => database.name === name)?.uuid;
}

/** Tells if a bucket with this exact name exists. */
async function hasBucket(run: RunCf, name: string): Promise<boolean> {
  const answer = await run(["r2", "buckets", "list", "--name-contains", name]);
  const { buckets } = JSON.parse(answer) as { buckets: { name: string }[] };
  return buckets.some((bucket) => bucket.name === name);
}

/**
 * Creates the D1 database and the R2 buckets of an environment if they do not exist, then applies
 * the pending migrations. Running it again changes nothing. The names match `cloudflare.config.ts`.
 */
export async function provision(run: RunCf, environment: RemoteEnvironment): Promise<void> {
  const databaseName = `${site.slug}-${environment}`;
  let databaseId = await findDatabaseId(run, databaseName);
  if (!databaseId) {
    await run(["d1", "create", "--name", databaseName, "--jurisdiction", jurisdiction]);
    databaseId = await findDatabaseId(run, databaseName);
    if (!databaseId) throw new Error(`The database ${databaseName} was not found once created.`);
    console.log(`Created the database ${databaseName}.`);
  }

  // The files of the customers, and their copies.
  for (const kind of ["files", "backup"]) {
    const bucketName = `${site.slug}-${kind}-${environment}`;
    if (await hasBucket(run, bucketName)) continue;
    await run([
      "r2",
      "buckets",
      "create",
      "--name",
      bucketName,
      "--cf-r2-jurisdiction",
      jurisdiction,
    ]);
    console.log(`Created the bucket ${bucketName}.`);
  }

  const apply = ["d1", "migrations", "apply", databaseId, "--dir"];
  await run([...apply, "../../packages/db/migrations"]);
  // The tables of this SaaS come second, because they reference the common ones.
  await run([...apply, "../../packages/db/saas/migrations", "--table", "saas_migrations"]);
  console.log(`${environment} is ready and its migrations are applied.`);
}

if (import.meta.main) {
  const environment = process.argv[2];
  if (environment === "staging" || environment === "production") {
    await provision(runCf, environment);
  } else {
    console.error("Usage: pnpm provision <staging|production>");
    process.exitCode = 1;
  }
}
