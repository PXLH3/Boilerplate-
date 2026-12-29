import { site } from "@repo/config/site";
import { beforeEach, expect, it, vi } from "vitest";
import { provision, type RunCf } from "./provision.ts";

const database = `${site.slug}-staging`;
const buckets = [`${site.slug}-files-staging`, `${site.slug}-backup-staging`];

/** Fake Cloudflare account: answers like the `cf` CLI and records what was created. */
function createAccount(databases: string[], buckets: string[]) {
  const commands: string[] = [];
  const run: RunCf = async (args) => {
    const command = args.join(" ");
    commands.push(command);
    const name = args[args.indexOf("--name") + 1] ?? "";
    if (command.startsWith("d1 create")) databases.push(name);
    if (command.startsWith("r2 buckets create")) buckets.push(name);
    if (command.startsWith("d1 list")) {
      return JSON.stringify(databases.map((item) => ({ name: item, uuid: `id-of-${item}` })));
    }
    if (command.startsWith("r2 buckets list")) {
      return JSON.stringify({ buckets: buckets.map((item) => ({ name: item })) });
    }
    return "";
  };
  return { databases, buckets, commands, run };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

it("creates what is missing, then migrates the new database by its ID", async () => {
  // Similar names must not be mistaken for the real ones.
  const account = createAccount(
    [`${database}-old`],
    buckets.map((name) => `${name}-old`),
  );
  await provision(account.run, "staging");
  expect(account.databases).toContain(database);
  expect(account.buckets).toEqual(expect.arrayContaining(buckets));
  const apply = `d1 migrations apply id-of-${database} --dir ../../packages/db`;
  expect(account.commands.slice(-2)).toEqual([
    `${apply}/migrations`,
    `${apply}/saas/migrations --table saas_migrations`,
  ]);
});

it("creates the database and the buckets in the European jurisdiction", async () => {
  const account = createAccount([], []);
  await provision(account.run, "staging");
  const created = account.commands.filter((command) => command.includes("create"));
  expect(created).toEqual([
    expect.stringContaining("--jurisdiction eu"),
    expect.stringContaining("--cf-r2-jurisdiction eu"),
    expect.stringContaining("--cf-r2-jurisdiction eu"),
  ]);
});

it("creates nothing the second time", async () => {
  const account = createAccount([database], [...buckets]);
  await provision(account.run, "staging");
  expect(account.commands.filter((command) => command.includes("create"))).toEqual([]);
});

it("stops before the migrations when a command fails", async () => {
  const commands: string[][] = [];
  const run: RunCf = async (args) => {
    commands.push(args);
    throw new Error("Not signed in");
  };
  await expect(provision(run, "staging")).rejects.toThrow("Not signed in");
  expect(commands).toHaveLength(1);
});
