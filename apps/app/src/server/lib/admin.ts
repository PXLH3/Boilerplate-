/** Addresses allowed in the admin panel, from the `ADMIN_EMAILS` secret, separated by commas. */
export function getAdminEmails(env: Env): string[] {
  return (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Tells if an account is an admin: a confirmed address listed in `ADMIN_EMAILS` with the `admin`
 * role. Removing the address from the list closes the panel at once.
 */
export function isAdmin(
  env: Env,
  user: { email: string; emailVerified: boolean; role?: string | null | undefined },
): boolean {
  return (
    user.role === "admin" &&
    user.emailVerified &&
    getAdminEmails(env).includes(user.email.toLowerCase())
  );
}
