import type { Database } from "@repo/db";
import { account, billingCustomer } from "@repo/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { ApiError } from "./errors.ts";
import type { AppEnv } from "./router.ts";
import { deleteOrganizationFiles } from "./storage.ts";
import { createStripe } from "./stripe.ts";

/**
 * Checks that the person who deletes something is really the signed-in user: with the password, or
 * for an account without one, with a sign-in less than ten minutes old.
 * Throws `account.wrong_password` or `account.sign_in_again`.
 */
export async function confirmIdentity(
  { db, auth, user, session }: AppEnv["Variables"],
  headers: Headers,
  password: string,
): Promise<void> {
  const [credential] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, user.id), eq(account.providerId, "credential")));
  if (credential) {
    try {
      await auth.api.verifyPassword({ body: { password }, headers });
    } catch {
      throw new ApiError(400, "account.wrong_password");
    }
  } else if (Date.now() - session.createdAt.getTime() > 10 * 60 * 1000) {
    throw new ApiError(403, "account.sign_in_again");
  }
}

/**
 * Stops the payments of organizations and deletes their files. Call it before deleting their
 * rows, which hold the ID of the Stripe customer. Safe to run again after a failure.
 */
export async function emptyOrganizations(env: Env, db: Database, ids: string[]): Promise<void> {
  const customers = await db
    .select({ id: billingCustomer.stripeCustomerId })
    .from(billingCustomer)
    .where(inArray(billingCustomer.organizationId, ids));
  // Payments stop first: if a later step fails, the user can safely try again.
  if (customers.length > 0) {
    const stripe = createStripe(env);
    for (const customer of customers) await deleteCustomer(stripe, customer.id);
  }
  for (const id of ids) await deleteOrganizationFiles(env.FILES, id);
}

/** Deletes a Stripe customer, which cancels its subscriptions. Accepts one already deleted. */
async function deleteCustomer(
  stripe: ReturnType<typeof createStripe>,
  customerId: string,
): Promise<void> {
  try {
    await stripe.customers.del(customerId);
  } catch (error) {
    const isMissing =
      error instanceof Error && "code" in error && error.code === "resource_missing";
    if (!isMissing) throw error;
  }
}
