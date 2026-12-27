import { createMiddleware } from "hono/factory";
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";
import { ApiError } from "../lib/errors.ts";
import type { AppEnv } from "../lib/router.ts";

/** Public keys of Cloudflare Access by team domain. `jose` caches them and refreshes them. */
const keySets = new Map<string, JWTVerifyGetKey>();

function getKeySet(teamDomain: string): JWTVerifyGetKey {
  const known = keySets.get(teamDomain);
  if (known) return known;
  const url = new URL(`https://${teamDomain}/cdn-cgi/access/certs`);
  const keySet = createRemoteJWKSet(url);
  keySets.set(teamDomain, keySet);
  return keySet;
}

/**
 * First lock of the admin panel: the token that Cloudflare Access adds to each request.
 * Skipped in local, where Access does not exist. Elsewhere a missing setting refuses everyone.
 */
export const requireAccess = createMiddleware<AppEnv>(async (c, next) => {
  const { ENVIRONMENT, ACCESS_TEAM_DOMAIN, ACCESS_AUD } = c.env;
  if (ENVIRONMENT !== "local") {
    const token = c.req.header("cf-access-jwt-assertion");
    if (!ACCESS_TEAM_DOMAIN || !ACCESS_AUD || !token) {
      throw new ApiError(403, "admin.access_required");
    }
    try {
      await jwtVerify(token, getKeySet(ACCESS_TEAM_DOMAIN), {
        issuer: `https://${ACCESS_TEAM_DOMAIN}`,
        audience: ACCESS_AUD,
      });
    } catch (error) {
      console.error("Cloudflare Access token refused", error);
      throw new ApiError(403, "admin.access_required");
    }
  }
  await next();
});

/** Second lock: the platform `admin` role, unrelated to organization roles. Runs after `requireSession`. */
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (c.var.user.role !== "admin") throw new ApiError(403, "auth.forbidden");
  await next();
});
