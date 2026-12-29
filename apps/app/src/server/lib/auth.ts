import { features } from "@repo/config/features";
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
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { invitationEmail } from "../emails/invitation.ts";
import { resetPasswordEmail } from "../emails/reset-password.ts";
import { verifyEmail } from "../emails/verify-email.ts";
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
 * Creates the personal organization of a user if it does not exist, and returns its id.
 * Safe to call again: the ids are derived from the user id, so nothing is created twice.
 */
export async function ensurePersonalOrganization(
  db: Database,
  user: {
    id: string;
    name: string;
    accountType?: string | null | undefined;
    companyName?: string | null | undefined;
  },
): Promise<string> {
  const organizationId = `personal-${user.id}`;
  const type = user.accountType === "company" ? "company" : "individual";
  const name = (type === "company" && user.companyName) || user.name;
  const createdAt = new Date();
  await db.batch([
    db
      .insert(schema.organization)
      .values({ id: organizationId, slug: organizationId, name, createdAt })
      .onConflictDoNothing(),
    db
      .insert(schema.member)
      .values({
        id: `owner-${user.id}`,
        organizationId,
        userId: user.id,
        role: "owner",
        createdAt,
      })
      .onConflictDoNothing(),
    db
      .insert(schema.billingProfile)
      .values({ organizationId, type, legalName: name })
      .onConflictDoNothing(),
  ]);
  return organizationId;
}

/** Returns the first organization that a user joined, after creating a personal one if needed. */
export async function getDefaultOrganizationId(db: Database, userId: string): Promise<string> {
  const [membership] = await db
    .select({ organizationId: schema.member.organizationId })
    .from(schema.member)
    .where(eq(schema.member.userId, userId))
    .orderBy(asc(schema.member.createdAt))
    .limit(1);
  if (membership) return membership.organizationId;

  const [user] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
  if (!user) throw new Error("Cannot create an organization for an unknown user");
  return ensurePersonalOrganization(db, user);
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
            await ensurePersonalOrganization(db, user);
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
        // Deleting one must also cancel its subscription and delete its files.
        disableOrganizationDeletion: true,
        requireEmailVerificationOnInvitation: true,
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
