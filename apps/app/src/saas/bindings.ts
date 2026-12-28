/**
 * Secrets and Cloudflare resources of this SaaS only, added to the ones of
 * `cloudflare.config.ts`. For example, with `bindings` from `cf/config`:
 * `OPENAI_API_KEY: bindings.secret()`. Add the name of each secret to `.dev.vars.example` too.
 */
export const saasBindings = {};
