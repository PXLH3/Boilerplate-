import { APIError, createAuthMiddleware } from "better-auth/api";
import { isPasswordCompromised } from "better-auth/plugins";

/** Longest wait for the answer of the service. */
const timeoutMs = 3000;

/** Endpoints of Better Auth that receive a new password, with the name of its field. */
const newPasswordFields: Record<string, string> = {
  "/sign-up/email": "password",
  "/change-password": "newPassword",
  "/reset-password": "newPassword",
};

/**
 * Tells if a password appears in the public leaks listed by Have I Been Pwned, which only receives
 * five characters of its hash. Accepts the password when the service is down or too slow: its
 * failure must not stop the signups.
 */
export async function isLeakedPassword(password: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Have I Been Pwned is too slow")), timeoutMs);
  });
  try {
    return await Promise.race([isPasswordCompromised(password), tooSlow]);
  } catch (error) {
    console.error("The password was not checked", error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Hook of Better Auth that refuses a leaked password with `PASSWORD_COMPROMISED`, the code of its
 * own plugin. That plugin is not used because it refuses every password when the service is down.
 */
export const refuseLeakedPassword = createAuthMiddleware(async (context) => {
  const field = newPasswordFields[context.path];
  const password: unknown = field && context.body?.[field];
  if (typeof password === "string" && (await isLeakedPassword(password))) {
    throw new APIError("BAD_REQUEST", {
      code: "PASSWORD_COMPROMISED",
      message: "This password appears in a known leak",
    });
  }
});
