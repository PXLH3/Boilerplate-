import { introspectWorkflow } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { alert, backupRun, errorLog, file, stripeEvent } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendAlerts } from "../src/server/lib/alerts.ts";
import { backupPage, purgeBackups, restorePage } from "../src/server/lib/backup.ts";
import { deletePrefix, getFileKey } from "../src/server/lib/storage.ts";
import { createUser, db, readEmails } from "./helpers.ts";

const { FILES, BACKUPS } = env;

beforeEach(async () => {
  await Promise.all([deletePrefix(FILES, ""), deletePrefix(BACKUPS, "")]);
  await db.batch([db.delete(file), db.delete(backupRun)]);
});

/** Lists every key of a bucket. */
const keys = async (bucket: R2Bucket) => (await bucket.list()).objects.map(({ key }) => key);

const read = async (bucket: R2Bucket, key: string) => (await bucket.get(key))?.text() ?? null;

/** Starts one of the two Workflows, waits for its end and returns its result. */
async function run(name: "BackupFiles" | "RestoreFiles"): Promise<unknown> {
  await using instances = await introspectWorkflow(env[name]);
  await exports[name].create();
  const [instance] = await instances.get();
  await instance?.waitForStatus("complete");
  return instance?.getOutput();
}

/** Adds a file to an organization, in the database and in the bucket. */
async function addFile(organizationId: string, content: string): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .insert(file)
    .values({ id, organizationId, name: "a.txt", contentType: "text/plain", size: content.length });
  await FILES.put(getFileKey(organizationId, id), content, {
    httpMetadata: { contentType: "text/plain" },
  });
  return id;
}

describe("backup", () => {
  it("copies the new files, once, and leaves the emails of the tests", async () => {
    await FILES.put("org/a", "one", { httpMetadata: { contentType: "text/plain" } });
    await FILES.put("org/b", "two");
    await FILES.put("outbox/x", "email");

    expect(await run("BackupFiles")).toEqual({ files: 2, bytes: 6, copied: 2 });
    expect(await keys(BACKUPS)).toEqual(["current/org/a", "current/org/b"]);
    const copy = await BACKUPS.head("current/org/a");
    expect(copy?.httpMetadata?.contentType).toBe("text/plain");

    expect(await run("BackupFiles")).toEqual({ files: 2, bytes: 6, copied: 0 });
    expect(await db.select().from(backupRun)).toMatchObject([{ files: 2, bytes: 6, copied: 0 }]);
  });

  it("keeps what was erased or replaced, then erases it for good after 30 days", async () => {
    await FILES.put("org/a", "one");
    await FILES.put("org/b", "two");
    await backupPage(env, "2027-03-01", "");
    await FILES.delete("org/a");
    await FILES.put("org/b", "other");
    await backupPage(env, "2027-03-02", "");
    expect(await keys(BACKUPS)).toEqual([
      "current/org/b",
      "deleted/2027-03-02/org/a",
      "deleted/2027-03-02/org/b",
    ]);
    expect(await read(BACKUPS, "current/org/b")).toBe("other");
    expect(await read(BACKUPS, "deleted/2027-03-02/org/b")).toBe("two");

    await purgeBackups(BACKUPS, new Date("2027-03-30T01:30:00Z"));
    expect(await keys(BACKUPS)).toHaveLength(3);
    // The files were erased on March 1 at the earliest.
    await purgeBackups(BACKUPS, new Date("2027-03-31T01:30:00Z"));
    expect(await keys(BACKUPS)).toEqual(["current/org/b"]);
  });

  it("compares page by page without taking a file for an erased one", async () => {
    /** Copies everything three files at a time, and returns how many were copied. */
    const copyAll = async (day: string) => {
      let after: string | null = "";
      let copied = 0;
      for (let turn = 0; after !== null && turn < 20; turn++) {
        const page: Awaited<ReturnType<typeof backupPage>> = await backupPage(env, day, after, 3);
        copied += page.copied;
        after = page.after;
      }
      expect(after).toBeNull();
      return copied;
    };
    const put = (names: string) =>
      Promise.all([...names].map((name) => FILES.put(`org/${name}`, "x")));
    const names = async (prefix: string) =>
      (await BACKUPS.list({ prefix })).objects.map(({ key }) => key.at(-1)).join("");

    await put("hijklmn");
    expect(await copyAll("2027-03-01")).toBe(7);
    // New files come before the known ones: the pages of the two buckets do not line up.
    await put("abcdefg");
    await FILES.delete(["org/i", "org/n"]);
    expect(await copyAll("2027-03-02")).toBe(7);
    expect(await names("current/")).toBe("abcdefghjklm");
    expect(await names("deleted/")).toBe("in");

    await FILES.delete([..."abcdefghjklm"].map((name) => `org/${name}`));
    expect(await copyAll("2027-03-03")).toBe(0);
    expect(await names("current/")).toBe("");
  });
});

describe("restoration", () => {
  it("puts back every file after the bucket was emptied", async () => {
    const { organizationId } = await createUser();
    const ids = await Promise.all(
      ["one", "two", "three"].map((text) => addFile(organizationId, text)),
    );
    await run("BackupFiles");
    await deletePrefix(FILES, "");
    // The next night, the backup sees them all as erased.
    await backupPage(env, "2999-01-01", "");
    const lost = await addFile(organizationId, "never copied");
    await FILES.delete(getFileKey(organizationId, lost));

    expect(await run("RestoreFiles")).toEqual({ restored: 3, missing: 1 });
    const contents = await Promise.all(
      ids.map((id) => read(FILES, getFileKey(organizationId, id))),
    );
    expect(contents).toEqual(["one", "two", "three"]);
    const restored = await FILES.head(getFileKey(organizationId, ids[0] ?? ""));
    expect(restored?.httpMetadata?.contentType).toBe("text/plain");
  });

  it("leaves what a customer erased, and never replaces a file", async () => {
    const { organizationId } = await createUser();
    const erased = await addFile(organizationId, "erased");
    const changed = await addFile(organizationId, "before");
    await run("BackupFiles");
    await db.delete(file).where(eq(file.id, erased));
    await FILES.delete(getFileKey(organizationId, erased));
    await FILES.put(getFileKey(organizationId, changed), "after");

    expect(await restorePage(env, db, "")).toEqual({ after: null, restored: 0, missing: 0 });
    expect(await FILES.head(getFileKey(organizationId, erased))).toBeNull();
    expect(await read(FILES, getFileKey(organizationId, changed))).toBe("after");
  });
});

it("tells the admins once when the backup stopped", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.batch([db.delete(alert), db.delete(errorLog), db.delete(stripeEvent)]);
  const admin = `test-agent-${crypto.randomUUID()}@example.com`;
  const finishedAt = new Date("2027-03-01T01:31:00Z");
  await db
    .insert(backupRun)
    .values({ day: "2027-03-01", files: 1, bytes: 1, copied: 1, finishedAt });
  const check = (date: string) => sendAlerts({ ...env, ADMIN_EMAILS: admin }, db, new Date(date));
  await check("2027-03-02T12:00:00Z");
  expect(await readEmails(admin)).toEqual([]);
  await check("2027-03-03T03:40:00Z");
  await check("2027-03-03T12:00:00Z");
  const emails = await readEmails(admin);
  expect(emails).toHaveLength(1);
  expect(emails[0]?.text).toContain("last success on 2027-03-01");
  vi.restoreAllMocks();
});

it("shows the last backup to the admin", async () => {
  const { browser } = await createUser({ admin: true });
  const path = "/api/admin/system";
  expect(await browser.ok("GET", path)).toMatchObject({ backup: null });
  await FILES.put("org/a", "one");
  await run("BackupFiles");
  expect(await browser.ok("GET", path)).toMatchObject({ backup: { files: 1, bytes: 3 } });
});
