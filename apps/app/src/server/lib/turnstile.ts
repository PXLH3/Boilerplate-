import { ApiError } from "./errors.ts";

const verifyUrl = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Refuses a request whose Turnstile token is missing or invalid. Does nothing in local.
 * Elsewhere a missing secret also refuses, so that a wrong setup never removes the protection.
 */
export async function verifyTurnstile(
  env: Env,
  token: string | undefined,
  ip: string | undefined,
): Promise<void> {
  if (env.ENVIRONMENT === "local") return;
  if (!env.TURNSTILE_SECRET_KEY || !token) throw new ApiError(403, "turnstile.failed");

  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) body.set("remoteip", ip);
  const response = await fetch(verifyUrl, { method: "POST", body });
  const result = (await response.json()) as { success?: boolean };
  if (result.success !== true) throw new ApiError(403, "turnstile.failed");
}
