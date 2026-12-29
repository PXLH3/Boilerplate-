/**
 * Workflows of this SaaS only: long jobs made of steps, each one saved and tried again on failure.
 * Use one for any work that can last more than 30 seconds after the answer, which is when
 * Cloudflare cancels `waitUntil`. Export a class that extends `WorkflowEntrypoint` from
 * `cloudflare:workers`, add its settings to `workflow-settings.ts`, then start it with
 * `exports.<class>.create()`, where `exports` comes from `cloudflare:workers`.
 */
export {};
