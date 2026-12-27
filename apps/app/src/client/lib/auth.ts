import { inferAdditionalFields, organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { Auth } from "../../server/lib/auth.ts";

/** Typed client of Better Auth. Admin actions are not here: they go through `/api/admin`. */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<Auth>(), organizationClient()],
});

/** Refusal of Better Auth, with its own code that `errors.ts` translates. */
export class AuthRequestError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "AuthRequestError";
    this.code = code;
  }
}

interface AuthResult<T> {
  data: T | null;
  error: { code?: string | undefined } | null;
}

/** Waits for a call to Better Auth and returns its data. Throws `AuthRequestError` when refused. */
export async function callAuth<T>(request: Promise<AuthResult<T>>): Promise<T> {
  const { data, error } = await request;
  if (error || data === null) throw new AuthRequestError(error?.code ?? "internal");
  return data;
}

/** Options that carry the Turnstile token of a protected form. */
export function withTurnstile(token: string) {
  return { headers: { "x-turnstile-token": token } };
}
