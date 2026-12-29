import { features } from "@repo/config/features";
import { getPlan } from "@repo/config/plans";
import {
  defaultLocale,
  getEnvironment,
  getUrls,
  type Locale,
  locales,
  site,
} from "@repo/config/site";
import type { Database } from "@repo/db";
import * as schema from "@repo/db/schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { admin, organization } from "better-auth/plugins";
import { and, asc, eq, inArray, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import { invitationEmail } from "../emails/invitation.ts";
import { resetPasswordEmail } from "../emails/reset-password.ts";
import { verifyEmail } from "../emails/verify-email.ts";
import { getActivePlan } from "./access.ts";
import { getAdminEmails } from "./admin.ts";
import { sendEmail } from "./email.ts";
import { refuseLeakedPassword } from "./leaked-password.ts";

interface AuthContext {
  env: Env;
  db: Database;
  /** Keeps the Worker alive while an email is sent after the response. */
  waitUntil: (promise: Promise<unknown>) => void;
}

/** Reads the language of an account, or the default one when it is missing or unknown. */
export function getUserLocale(user: object): Locale {
  const saved = "locale" in user ? user.locale : undefined;
  return locales.find((locale) => locale === saved) ?? defaultLocale;
}

/**
 * Checks and trims the name of an organization, when it has one: members read it, and so do the
 * people it invites. Better Auth accepts any length.
 */
function cleanName(changes: { name?: string }): { name?: string } {
  if (changes.name === undefined) return {};
  const name = z.string().trim().min(1).max(100).safeParse(changes.name);
  if (!name.success) throw new APIError("BAD_REQUEST", { code: "VALIDATION_ERROR" });
  return { name: name.data };
}

/**
 * Creates a personal organization for a user who belongs to none. Does nothing for the others, so
 * requests at the same time create a single one. `organizationId` must never have been used: the
 * organization that a user left belongs to its other members, and sales outlive a deleted one.
 */
async function createPersonalOrganization(
  db: Database,
  user: {
    id: string;
    name: string;
    accountType?: string | null | undefined;
    companyName?: string | null | undefined;
  },
  organizationId: string,
): Promise<void> {
  const type = user.accountType === "company" ? "company" : "individual";
  const name = (type === "company" && user.companyName) || user.name;
  const createdAt = new Date();
  const memberships = db.select().from(schema.member).where(eq(schema.member.userId, user.id));
  const members = db
    .select()
    .from(schema.member)
    .where(eq(schema.member.organizationId, organizationId));
  // A batch is one transaction: nobody can join an organization between two steps.
  await db.batch([
    db
      .insert(schema.organization)
      .values({ id: organizationId, slug: organizationId, name, createdAt })
      .onConflictDoNothing(),
    db
      .insert(schema.billingProfile)
      .values({ organizationId, type, legalName: name })
      .onConflictDoNothing(),
    db.insert(schema.member).select(
      db
        .select({
          id: sql<string>`${crypto.randomUUID()}`.as("id"),
          organizationId: sql<string>`${organizationId}`.as("organization_id"),
          userId: schema.user.id,
          role: sql<string>`'owner'`.as("role"),
          createdAt: sql<Date>`${createdAt.getTime()}`.as("created_at"),
        })
        .from(schema.user)
        .where(and(eq(schema.user.id, user.id), notExists(memberships))),
    ),
    // The user already had one: the organization that nobody joined goes away.
    db
      .delete(schema.organization)
      .where(and(eq(schema.organization.id, organizationId), notExists(members))),
  ]);
}

/** Returns the first organization that a user joined, after creating a personal one if needed. */
export async function getDefaultOrganizationId(db: Database, userId: string): Promise<string> {
  const findFirst = async () => {
    const [membership] = await db
      .select({ organizationId: schema.member.organizationId })
      .from(schema.member)
      .where(eq(schema.member.userId, userId))
      .orderBy(asc(schema.member.createdAt))
      .limit(1);
    return membership?.organizationId;
  };
  const existing = await findFirst();
  if (existing) return existing;

  const [user] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
  if (!user) throw new Error("Cannot create an organization for an unknown user");
  await createPersonalOrganization(db, user, crypto.randomUUID());
  const created = await findFirst();
  if (!created) throw new Error("The personal organization was not created");
  return created;
}

/** Gives the platform `admin` role to a confirmed address of `ADMIN_EMAILS` when it signs in. */
async function grantAdminRole(env: Env, db: Database, userId: string): Promise<void> {
  const emails = getAdminEmails(env);
  if (emails.length === 0) return;
  await db
    .update(schema.user)
    .set({ role: "admin" })
    .where(
      and(
        eq(schema.user.id, userId),
        eq(schema.user.emailVerified, true),
        inArray(sql`lower(${schema.user.email})`, emails),
      ),
    );
}

/** Stops an address of `ADMIN_EMAILS` from signing in without its password. */
async function refuseAdmin(env: Env, db: Database, userId: string): Promise<void> {
  const [user] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
  if (user && getAdminEmails(env).includes(user.email.toLowerCase())) {
    throw new APIError("FORBIDDEN", { message: "Admins sign in with their password" });
  }
}

/**
 * Configures Better Auth: email and password, organizations and the platform `admin` role.
 * Created for each request, because the bindings only exist during a request.
 */
export function createAuth({ env, db, waitUntil }: AuthContext) {
  const urls = getUrls(getEnvironment(env.ENVIRONMENT));
  /** Reads how many people the plan of an organization allows. */
  const getMemberLimit = async (organizationId: string) =>
    getPlan(await getActivePlan(db, organizationId)).limits.members;

  return betterAuth({
    appName: site.name,
    baseURL: urls.app,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    // `middleware/rate-limit.ts` replaces it: an in-memory counter is not shared between Workers.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    advanced: {
      backgroundTasks: { handler: waitUntil },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    user: {
      additionalFields: {
        accountType: {
          type: "string",
          required: true,
          defaultValue: "individual",
          validator: { input: z.enum(schema.accountTypes) },
        },
        companyName: {
          type: "string",
          required: false,
          validator: { input: z.string().trim().max(200) },
        },
        /** Set by the server when the account is created. */
        termsAcceptedAt: { type: "date", required: false, input: false },
        locale: {
          type: "string",
          required: true,
          defaultValue: defaultLocale,
          validator: { input: z.enum(locales) },
        },
      },
      changeEmail: { enabled: true },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendEmail(env, user.email, resetPasswordEmail(getUserLocale(user), url)),
    },
    ...(features.googleSignIn && {
      socialProviders: {
        google: {
          clientId: env.GOOGLE_CLIENT_ID ?? "",
          clientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
        },
      },
    }),
    hooks: { before: refuseLeakedPassword },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) =>
        sendEmail(env, user.email, verifyEmail(getUserLocale(user), url)),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({ data: { ...user, termsAcceptedAt: new Date() } }),
          after: async (user) => {
            // `metrics.ts` finds the first organization of a user by this name.
            await createPersonalOrganization(db, user, `personal-${user.id}`);
          },
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            await grantAdminRole(env, db, session.userId);
            // The admin panel wants a password before its code: Google alone is not enough.
            if (context?.path?.startsWith("/callback")) await refuseAdmin(env, db, session.userId);
            return {
              data: {
                ...session,
                activeOrganizationId: await getDefaultOrganizationId(db, session.userId),
              },
            };
          },
        },
      },
    },
    plugins: [
      organization({
        allowUserToCreateOrganization: features.teams,
        // `routes/organization.ts` does it, with its subscription and its files.
        disableOrganizationDeletion: true,
        requireEmailVerificationOnInvitation: true,
        membershipLimit: (_user, { id }) => getMemberLimit(id),
        // An invitation takes a place, so that nobody is refused when they accept it.
        invitationLimit: async ({ organization: { id } }) => {
          const members = await db.$count(schema.member, eq(schema.member.organizationId, id));
          return (await getMemberLimit(id)) - members;
        },
        organizationHooks: {
          beforeCreateOrganization: async ({ organization }) => ({ data: cleanName(organization) }),
          beforeUpdateOrganization: async ({ organization }) => ({ data: cleanName(organization) }),
        },
        sendInvitationEmail: ({ id, email, organization: { name }, inviter }) =>
          sendEmail(
            env,
            email,
            invitationEmail(
              getUserLocale(inviter.user),
              name,
              `${urls.app}/accept-invitation?id=${id}`,
            ),
          ),
      }),
      admin({ impersonationSessionDuration: 60 * 60 }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = Auth["$Infer"]["Session"];
