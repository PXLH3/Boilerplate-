import { OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@repo/db";
import type { Auth, AuthSession } from "./auth.ts";
import { ApiError, errorCodes } from "./errors.ts";

/** Organization that the request acts for, with the role of the user in it. */
export interface Membership {
  organizationId: string;
  role: string;
}

/** Values shared by the middleware and the routes of a request. */
export interface AppEnv {
  Bindings: Env;
  Variables: {
    db: Database;
    auth: Auth;
    /** Set by `requireSession`. */
    user: AuthSession["user"];
    /** Set by `requireSession`. */
    session: AuthSession["session"];
    /** Set by `requireMember`. */
    membership: Membership;
  };
}

/** Creates a router that answers `request.invalid` when an input does not match its schema. */
export function createRouter() {
  return new OpenAPIHono<AppEnv>({
    defaultHook: (result) => {
      if (!result.success) throw new ApiError(400, "request.invalid");
    },
  });
}

const errorSchema = z.object({ code: z.enum(errorCodes) }).openapi("Error");

/** Describes a JSON body for a route definition. */
export function json<T extends z.ZodType>(schema: T, description: string) {
  return { description, content: { "application/json": { schema } } };
}

/** Describes a required JSON input for a route definition. */
export function jsonBody<T extends z.ZodType>(schema: T) {
  return { required: true, content: { "application/json": { schema } } };
}

/** Error shared by all routes: the status tells the category and `code` the reason. */
export const errorResponses = {
  "4XX": json(errorSchema, "Refused request, with a stable error code"),
  "5XX": json(errorSchema, "Server error, with a stable error code"),
} as const;

/** Answer of the routes that only confirm an action. */
export const okSchema = z.object({ ok: z.literal(true) }).openapi("Ok");

/** Date sent as an ISO 8601 string. */
export const dateSchema = z.iso.datetime();
