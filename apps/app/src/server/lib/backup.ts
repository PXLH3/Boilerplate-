import type { Database } from "@repo/db";
import { file } from "@repo/db/schema";
import { asc, gt } from "drizzle-orm";
import { deletePrefix, getFileKey } from "./storage.ts";

type Buckets = Pick<Env, "FILES" | "BACKUPS">;

const dayMs = 24 * 60 * 60 * 1000;

/** Copies of the files that still exist. */
const currentPrefix = "current/";
/** Copies of the files erased since, under the day when the backup noticed it. */
const deletedPrefix = "deleted/";
/** Emails kept outside production for the tests. They belong to no customer. */
const ignoredPrefix = "outbox/";

/**
 * Days that the copy of an erased file is kept. The backup notices a deletion up to one day late,
 * so the content is gone 30 days after it at most, as the privacy policy says.
 */
const retentionDays = 29;

/** Files handled by one step of a Workflow. */
const pageSize = 200;

/** Day of a date in UTC, as `YYYY-MM-DD`. */
export const toDay = (date: Date) => date.toISOString().slice(0, 10);

/** Result of one page. `after` is the last key seen, `null` when nothing is left. */
interface BackupPage {
  after: string | null;
  files: number;
  bytes: number;
  copied: number;
}

/** Moves the copy of a file that was erased or replaced under the day given. */
async function setAside(bucket: R2Bucket, key: string, day: string): Promise<void> {
  const copy = await bucket.get(currentPrefix + key);
  if (!copy) return;
  const { httpMetadata, customMetadata } = copy;
  await bucket.put(`${deletedPrefix}${day}/${key}`, copy.body, { httpMetadata, customMetadata });
  await bucket.delete(currentPrefix + key);
}

/**
 * Copies the new and changed files that follow `after`, and sets aside the copies of the ones
 * erased since. Both buckets list their keys in the same order, so comparing one page of each is
 * enough, and nothing about the backup is stored elsewhere. Running it twice changes nothing.
 */
export async function backupPage(
  { FILES, BACKUPS }: Buckets,
  day: string,
  after: string,
  limit = pageSize,
): Promise<BackupPage> {
  const [files, copies] = await Promise.all([
    FILES.list({ limit, ...(after && { startAfter: after }) }),
    BACKUPS.list({ prefix: currentPrefix, limit, startAfter: currentPrefix + after }),
  ]);
  const copied = new Map(
    copies.objects.map((copy) => [copy.key.slice(currentPrefix.length), copy] as const),
  );
  // Beyond the shorter page, a missing key proves nothing: it is compared next time.
  const ends = [
    files.truncated ? files.objects.at(-1)?.key : undefined,
    copies.truncated ? [...copied.keys()].at(-1) : undefined,
  ].filter((key) => key !== undefined);
  const end = ends.sort()[0];
  const isInPage = (key: string) => end === undefined || key <= end;

  const page: BackupPage = { after: end ?? null, files: 0, bytes: 0, copied: 0 };
  const existing = new Set<string>();
  for (const { key, size, uploaded } of files.objects) {
    if (!isInPage(key) || key.startsWith(ignoredPrefix)) continue;
    existing.add(key);
    page.files += 1;
    page.bytes += size;
    const copy = copied.get(key);
    if (copy && copy.size === size && copy.uploaded >= uploaded) continue;
    const content = await FILES.get(key);
    // Erased since the list was read: the next backup will notice it.
    if (!content) continue;
    if (copy) await setAside(BACKUPS, key, day);
    const { httpMetadata, customMetadata } = content;
    await BACKUPS.put(currentPrefix + key, content.body, { httpMetadata, customMetadata });
    page.copied += 1;
  }
  for (const key of copied.keys()) {
    if (isInPage(key) && !existing.has(key)) await setAside(BACKUPS, key, day);
  }
  return page;
}

/** Lists the days that hold copies of erased files, oldest first. */
async function listDays(bucket: R2Bucket): Promise<string[]> {
  const { delimitedPrefixes } = await bucket.list({ prefix: deletedPrefix, delimiter: "/" });
  return delimitedPrefixes.map((prefix) => prefix.slice(deletedPrefix.length, -1)).sort();
}

/** Erases for good the copies of the files erased 30 days ago. */
export async function purgeBackups(bucket: R2Bucket, now: Date): Promise<void> {
  const limit = toDay(new Date(now.getTime() - retentionDays * dayMs));
  for (const day of await listDays(bucket)) {
    if (day <= limit) await deletePrefix(bucket, `${deletedPrefix}${day}/`);
  }
}

/** Result of one page. `after` is the last file seen, `null` when nothing is left. */
interface RestorePage {
  after: string | null;
  restored: number;
  missing: number;
}

/**
 * Puts back the content of the files listed in the database that lost it, starting after the file
 * `after`. The database decides: a file that a customer erased has no row, so it stays erased. A
 * file that still has its content is never replaced.
 */
export async function restorePage(
  { FILES, BACKUPS }: Buckets,
  db: Database,
  after: string,
): Promise<RestorePage> {
  const rows = await db
    .select({ id: file.id, organizationId: file.organizationId })
    .from(file)
    .where(gt(file.id, after))
    .orderBy(asc(file.id))
    .limit(pageSize);
  const page: RestorePage = {
    after: rows.length === pageSize ? (rows.at(-1)?.id ?? null) : null,
    restored: 0,
    missing: 0,
  };
  const days = await listDays(BACKUPS);
  // The latest copy first.
  const prefixes = [currentPrefix, ...days.reverse().map((day) => `${deletedPrefix}${day}/`)];
  for (const { id, organizationId } of rows) {
    const key = getFileKey(organizationId, id);
    if (await FILES.head(key)) continue;
    const copy = await findCopy(BACKUPS, prefixes, key);
    if (copy) {
      const { httpMetadata, customMetadata } = copy;
      await FILES.put(key, copy.body, { httpMetadata, customMetadata });
      page.restored += 1;
    } else {
      page.missing += 1;
    }
  }
  return page;
}

/** Reads the first copy of a file found under the prefixes, or `null`. */
async function findCopy(
  bucket: R2Bucket,
  prefixes: string[],
  key: string,
): Promise<R2ObjectBody | null> {
  for (const prefix of prefixes) {
    const copy = await bucket.get(prefix + key);
    if (copy) return copy;
  }
  return null;
}
