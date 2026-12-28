/** Error codes of this SaaS only, such as `saas.no_credits`. `client/errors.ts` translates them. */
export const saasErrorCodes = [] as const satisfies `saas.${string}`[];
