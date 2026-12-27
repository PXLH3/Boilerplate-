import { createMiddleware } from "hono/factory";
import { ApiError } from "../lib/errors.ts";
import type { AppEnv } from "../lib/router.ts";

/** Limits the requests of one IP address. The limits are in `cloudflare.config.ts`. */
export function rateLimit(binding: "AUTH_RATE_LIMIT" | "API_RATE_LIMIT") {
  return createMiddleware<AppEnv>(async (c, next) => {
    const key = c.req.header("cf-connecting-ip") ?? "unknown";
    const { success } = await c.env[binding].limit({ key });
    if (!success) throw new ApiError(429, "rate_limited");
    await next();
  });
}
