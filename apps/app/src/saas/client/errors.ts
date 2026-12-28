import type { saasErrorCodes } from "../errors.ts";

/** Message of each error of this SaaS. A new code does not compile until it is here. */
export const saasErrorMessages: Record<(typeof saasErrorCodes)[number], () => string> = {};
