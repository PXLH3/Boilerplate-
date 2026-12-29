import { commerce } from "@repo/config/commerce";
import { features } from "@repo/config/features";
import type { PlanId } from "@repo/config/plans";
import { getEnvironment } from "@repo/config/site";
import type { Database } from "@repo/db";
import { freeClaim, member, organization, user } from "@repo/db/schema";
import { and, asc, count, eq, isNull, lt, notExists, sql } from "drizzle-orm";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { isOwner } from "../middleware/auth.ts";
import { reportError } from "./alerts.ts";
import { ApiError, type ErrorCode } from "./errors.ts";
import { sha256 } from "./hash.ts";
import type { AppEnv } from "./router.ts";
// https://github.com/disposable-email-domains/disposable-email-domains (CC0), on 2026-12-26.
import temporaryDomains from "./temporary-email-domains.json" with { type: "json" };

const dayMs = 24 * 60 * 60 * 1000;
/** How long the address of a network is kept, and a claim after its organization is deleted. */
const memoryDays = 30;
/** Organizations that can start their free use from one network: a family or a small office. */
const maxPerNetwork = 3;
/** Holds the ID of the organization that uses the free plan in this browser. */
const cookieName = "free_use";

/** Why an organization gets nothing for free. */
export type FreeRefusal = Extract<ErrorCode, `free.${string}`>;

const temporary = new Set(temporaryDomains);

/** Tells if an address belongs to a service that gives a new mailbox to anyone, for minutes. */
export function isTemporaryEmail(email: string): boolean {
  const labels = email
    .toLowerCase()
    .slice(email.lastIndexOf("@") + 1)
    .split(".");
  return labels.some((_, index) => temporary.has(labels.slice(index).join(".")));
}

/**
 * Gives the same text for the addresses of one mailbox: what follows a `+` is ignored, and so are
 * the dots of Gmail. Only for a comparison: never send an email to it.
 */
export function normalizeEmail(email: string): string {
  const separator = email.lastIndexOf("@");
  const domain = email.slice(separator + 1).toLowerCase();
  const name = email
    .slice(0, separator)
    .toLowerCase()
    .replace(/(?<=.)\+.*$/, "");
  return domain === "gmail.com" || domain === "googlemail.com"
    ? `${name.replaceAll(".", "")}@gmail.com`
    : `${name}@${domain}`;
}

/** Network of an IP address. A home gets a whole IPv6 block, of which only the first half is fixed. */
export function getNetwork(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [start = "", end] = ip.toLowerCase().split("::");
  const groups = start ? start.split(":") : [];
  const last = end ? end.split(":") : [];
  while (end !== undefined && groups.length + last.length < 8) groups.push("0");
  return [...groups, ...last]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

/** Calendar month of a date in UTC, as `YYYY-MM`. */
const getMonth = (date: Date) => date.toISOString().slice(0, 7);

/** The person behind an organization, as far as the free use is concerned. */
interface Person {
  userKey: string;
  emailKey: string;
  networkKey: string | null;
  /** Organization that already used the free plan in this browser. */
  knownOrganizationId: string | null;
  hasTemporaryEmail: boolean;
}

/**
 * The browser and the network of a request tell nothing about the owner when another member sends
 * it, or an admin signed in as a customer.
 */
const isOwnerPresent = ({ membership, session }: AppEnv["Variables"]) =>
  isOwner(membership.role) && !session.impersonatedBy;

/** Describes the owner of the active organization with keyed hashes: nobody can read them back. */
async function identifyOwner(c: Context<AppEnv>): Promise<Person> {
  const { db, membership } = c.var;
  const isPresent = isOwnerPresent(c.var);
  let owner: { id: string; email: string } | undefined = c.var.user;
  if (!isOwner(membership.role)) {
    const members = await db
      .select({ id: user.id, email: user.email, role: member.role })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(member.organizationId, membership.organizationId))
      .orderBy(asc(member.createdAt));
    owner = members.find(({ role }) => isOwner(role));
    if (!owner) throw new Error("This organization has no owner");
  }
  const hash = (kind: string, value: string) =>
    sha256(`${c.env.BETTER_AUTH_SECRET}:free-use:${kind}:${value}`);
  const ip = isPresent ? c.req.header("cf-connecting-ip") : undefined;
  const [userKey, emailKey, networkKey] = await Promise.all([
    hash("user", owner.id),
    hash("email", normalizeEmail(owner.email)),
    ip ? hash("network", getNetwork(ip)) : null,
  ]);
  return {
    userKey,
    emailKey,
    networkKey,
    knownOrganizationId: (isPresent && getCookie(c, cookieName)) || null,
    hasTemporaryEmail: isTemporaryEmail(owner.email),
  };
}

/** Conditions of the free use, in SQL so that the check and the write are a single query. */
function getConditions(organizationId: string, person: Person, month: string) {
  const { userKey, emailKey, networkKey, knownOrganizationId } = person;
  const limit = commerce.freeOrganizationsPerMonth;
  const isClaimed = sql`EXISTS (SELECT 1 FROM ${freeClaim} WHERE organization_id = ${organizationId})`;
  const isCurrent = sql`EXISTS (
    SELECT 1 FROM ${freeClaim} WHERE organization_id = ${organizationId} AND month = ${month})`;
  return {
    isClaimed,
    isCurrent,
    // An organization keeps its free use, whoever owns it or connects from the same place later.
    isUsedElsewhere: sql`(NOT ${isClaimed} AND (
      EXISTS (SELECT 1 FROM ${freeClaim}
        WHERE user_key = ${userKey} OR email_key = ${emailKey}
          OR organization_id = ${knownOrganizationId})
      OR (SELECT COUNT(*) FROM ${freeClaim} WHERE network_key = ${networkKey}) >= ${maxPerNetwork}))`,
    isSoldOut:
      limit === null
        ? sql`0`
        : sql`(NOT ${isCurrent}
            AND (SELECT COUNT(*) FROM ${freeClaim} WHERE month = ${month}) >= ${limit})`,
  };
}

/** Reads where an organization stands: already using the free plan this month, or refused. */
async function readState(db: Database, organizationId: string, person: Person, month: string) {
  const { isClaimed, isCurrent, isUsedElsewhere, isSoldOut } = getConditions(
    organizationId,
    person,
    month,
  );
  const [row] = await db.all<Record<"claimed" | "current" | "used" | "soldOut", number>>(
    sql`SELECT ${isClaimed} AS claimed, ${isCurrent} AS current, ${isUsedElsewhere} AS used,
      ${isSoldOut} AS soldOut`,
  );
  if (!row) throw new Error("The free use was not read");
  let refusal: FreeRefusal | null = null;
  if (!row.claimed && person.hasTemporaryEmail) refusal = "free.temporary_email";
  else if (row.used) refusal = "free.already_used";
  else if (row.soldOut) refusal = "free.sold_out";
  return { isCurrent: Boolean(row.current), refusal };
}

/** Tells the admins that the last place of the month is taken, once. */
async function warnWhenFull(db: Database, month: string): Promise<void> {
  const [places] = await db
    .select({ taken: count() })
    .from(freeClaim)
    .where(eq(freeClaim.month, month));
  if (places?.taken !== commerce.freeOrganizationsPerMonth) return;
  const error = new Error(`Every free place of ${month} is taken`);
  error.name = "NoPlaceLeft";
  await reportError(db, error, { method: "LIMIT", route: "free-plan" });
}

/**
 * Tells why the active organization would get nothing for free, or `null`. Writes nothing: use it
 * to warn before an action. Always `null` without `features.limitFreeUse`.
 */
export async function findFreeRefusal(c: Context<AppEnv>): Promise<FreeRefusal | null> {
  if (!features.limitFreeUse) return null;
  const { organizationId } = c.var.membership;
  const person = await identifyOwner(c);
  return (await readState(c.var.db, organizationId, person, getMonth(new Date()))).refusal;
}

/**
 * Takes the free use of its owner for the active organization, and tells why when it cannot. The
 * first organization of a person keeps it: the others must pay. Call it before giving anything
 * that costs money. Always `null` without `features.limitFreeUse`.
 */
export async function claimFreeUse(c: Context<AppEnv>): Promise<FreeRefusal | null> {
  if (!features.limitFreeUse) return null;
  const { db } = c.var;
  const { organizationId } = c.var.membership;
  const person = await identifyOwner(c);
  const month = getMonth(new Date());
  const state = await readState(db, organizationId, person, month);
  if (state.refusal) return state.refusal;

  if (!state.isCurrent) {
    const { isUsedElsewhere, isSoldOut } = getConditions(organizationId, person, month);
    const { userKey, emailKey, networkKey } = person;
    const { meta } = await db.run(sql`
      INSERT INTO ${freeClaim}
        (organization_id, user_key, email_key, network_key, month, created_at)
      SELECT ${organizationId}, ${userKey}, ${emailKey}, ${networkKey}, ${month}, ${Date.now()}
      WHERE NOT ${isUsedElsewhere} AND NOT ${isSoldOut}
      ON CONFLICT (organization_id) DO UPDATE SET month = excluded.month`);
    if (meta.changes === 0) {
      // Another request took the free use of this person, or the last place, just before.
      return (await readState(db, organizationId, person, month)).refusal ?? "free.already_used";
    }
    await warnWhenFull(db, month);
  }
  if (isOwnerPresent(c.var) && person.knownOrganizationId !== organizationId) {
    setCookie(c, cookieName, organizationId, {
      path: "/api",
      httpOnly: true,
      secure: getEnvironment(c.env.ENVIRONMENT) !== "local",
      sameSite: "Lax",
      maxAge: 365 * 24 * 60 * 60,
    });
  }
  return null;
}

/** Refuses what the free plan gives to an organization without any right to it. */
export async function requireFreeUse(c: Context<AppEnv>, plan: PlanId): Promise<void> {
  const refusal = plan === "free" ? await claimFreeUse(c) : null;
  if (refusal) throw new ApiError(403, refusal);
}

/**
 * Forgets the networks after 30 days, and the claims 30 days after their organization is deleted:
 * deleting an account and coming back the same month gives nothing more.
 */
export async function purgeFreeClaims(db: Database, now: Date): Promise<void> {
  const limit = new Date(now.getTime() - memoryDays * dayMs);
  await db.batch([
    db.update(freeClaim).set({ networkKey: null }).where(lt(freeClaim.createdAt, limit)),
    db.delete(freeClaim).where(lt(freeClaim.releasedAt, limit)),
    db
      .update(freeClaim)
      .set({ releasedAt: now })
      .where(
        and(
          isNull(freeClaim.releasedAt),
          notExists(
            db
              .select({ id: organization.id })
              .from(organization)
              .where(eq(organization.id, freeClaim.organizationId)),
          ),
        ),
      ),
  ]);
}
