import { features } from "@repo/config/features";
import { ApiError } from "../lib/errors.ts";
import { createRouter } from "../lib/router.ts";
import { verifyTurnstile } from "../lib/turnstile.ts";
import { rateLimit } from "../middleware/rate-limit.ts";

const base = "/api/auth";

/** Endpoints that a robot would abuse: each call needs a Turnstile token. */
const turnstilePaths = new Set([
  "/sign-up/email",
  "/sign-in/email",
  "/request-password-reset",
  "/send-verification-email",
]);

/** The only organization endpoints left when teams are off. */
const personalOrganizationPaths = new Set([
  "/organization/list",
  "/organization/set-active",
  "/organization/get-full-organization",
]);

/** The only changes allowed while an admin is signed in as a customer. */
const impersonationPaths = new Set(["/sign-out", "/organization/set-active"]);

/**
 * Endpoints of Better Auth, kept out of the OpenAPI file because the front end calls them with
 * the typed client of Better Auth. This router only adds the refusals that Better Auth ignores.
 */
export const authRoutes = createRouter();

// Reading the session happens on every page, so only the writes use the strict limit.
authRoutes.post("/*", rateLimit("AUTH_RATE_LIMIT"));

authRoutes.all("/*", async (c) => {
  const path = c.req.path.slice(base.length);

  // The admin panel uses `/api/admin`, which checks Cloudflare Access and writes the audit log.
  if (path.startsWith("/admin/")) throw new ApiError(404, "not_found");

  if (
    !features.teams &&
    path.startsWith("/organization/") &&
    !personalOrganizationPaths.has(path)
  ) {
    throw new ApiError(404, "not_found");
  }

  if (turnstilePaths.has(path)) {
    await verifyTurnstile(
      c.env,
      c.req.header("x-turnstile-token"),
      c.req.header("cf-connecting-ip"),
    );
  }

  if (c.req.method !== "GET" && !impersonationPaths.has(path)) {
    const current = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
    if (current?.session.impersonatedBy) throw new ApiError(403, "impersonation.forbidden");
  }

  return c.var.auth.handler(c.req.raw);
});
