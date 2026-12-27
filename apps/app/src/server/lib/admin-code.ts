import type { Locale } from "@repo/config/site";
import type { Database } from "@repo/db";
import { adminVerification } from "@repo/db/schema";
import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import { adminCodeEmail } from "../emails/admin-code.ts";
import { sendEmail } from "./email.ts";
import { ApiError } from "./errors.ts";
import { sha256 } from "./hash.ts";

const codeLifetimeMs = 10 * 60 * 1000;
const resendDelayMs = 60 * 1000;
const windowMs = 60 * 60 * 1000;
const maxSendsPerWindow = 6;
const maxAttempts = 5;
/** How long the panel stays open after a right code. */
const verifiedMs = 12 * 60 * 60 * 1000;

/** Six digits, without the bias of a modulo. */
function createCode(): string {
  const limit = Math.floor(2 ** 32 / 1_000_000) * 1_000_000;
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value);
  while ((value[0] ?? 0) >= limit);
  return String((value[0] ?? 0) % 1_000_000).padStart(6, "0");
}

/** Tells if this session already gave the right code. */
export async function isVerified(db: Database, sessionId: string): Promise<boolean> {
  const [row] = await db
    .select({ until: adminVerification.verifiedUntil })
    .from(adminVerification)
    .where(eq(adminVerification.sessionId, sessionId));
  return Boolean(row?.until && row.until.getTime() > Date.now());
}

interface Recipient {
  sessionId: string;
  userId: string;
  email: string;
  locale: Locale;
}

/** Emails a new code. Refuses with `rate_limited` when codes are asked too often. */
export async function sendCode(env: Env, db: Database, to: Recipient): Promise<void> {
  const now = new Date();
  const [row] = await db
    .select()
    .from(adminVerification)
    .where(eq(adminVerification.sessionId, to.sessionId));
  // The limit follows the person, so that a new sign-in does not reset it.
  const [recent] = await db
    .select({ sends: sql<number>`coalesce(sum(${adminVerification.sends}), 0)` })
    .from(adminVerification)
    .where(
      and(
        eq(adminVerification.userId, to.userId),
        sql`${adminVerification.windowStartedAt} > ${now.getTime() - windowMs}`,
      ),
    );
  const tooSoon = row && now.getTime() - row.sentAt.getTime() < resendDelayMs;
  if (tooSoon || (recent?.sends ?? 0) >= maxSendsPerWindow) {
    throw new ApiError(429, "rate_limited");
  }

  const code = createCode();
  const sameWindow = row && now.getTime() - row.windowStartedAt.getTime() < windowMs;
  const values = {
    userId: to.userId,
    codeHash: await sha256(`${to.sessionId}:${code}`),
    expiresAt: new Date(now.getTime() + codeLifetimeMs),
    attempts: 0,
    sends: sameWindow ? row.sends + 1 : 1,
    windowStartedAt: sameWindow ? row.windowStartedAt : now,
    sentAt: now,
  };
  await db
    .insert(adminVerification)
    .values({ sessionId: to.sessionId, ...values })
    .onConflictDoUpdate({ target: adminVerification.sessionId, set: values });
  await sendEmail(env, to.email, adminCodeEmail(to.locale, code));
}

/** Checks a code, once, and opens the panel. Refuses with `admin.wrong_code`. */
export async function verifyCode(db: Database, sessionId: string, code: string): Promise<void> {
  // Counted before the check, in one query, so that parallel requests cannot try more codes.
  const [row] = await db
    .update(adminVerification)
    .set({ attempts: sql`${adminVerification.attempts} + 1` })
    .where(
      and(
        eq(adminVerification.sessionId, sessionId),
        isNotNull(adminVerification.codeHash),
        lt(adminVerification.attempts, maxAttempts),
      ),
    )
    .returning();
  if (!row || row.expiresAt.getTime() < Date.now()) throw new ApiError(400, "admin.wrong_code");
  if (row.codeHash !== (await sha256(`${sessionId}:${code}`))) {
    throw new ApiError(400, "admin.wrong_code");
  }
  await db
    .update(adminVerification)
    .set({ codeHash: null, verifiedUntil: new Date(Date.now() + verifiedMs) })
    .where(eq(adminVerification.sessionId, sessionId));
}
