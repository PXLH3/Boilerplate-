import { registerHooks } from "node:module";

/**
 * Empty stand-ins for the modules that only exist inside a Worker. Import this file first in a
 * script that loads the code of the server in Node, such as the routes to read their schemas.
 * Nothing works through them: they only let the code load.
 */
const modules: Record<string, string> = {
  "cloudflare:workers": `
    export class WorkflowEntrypoint {}
    export class WorkerEntrypoint {}
    export class DurableObject {}
    export class RpcTarget {}
    export const env = {};
    export const exports = {};
    export function waitUntil() {}`,
  "cloudflare:workflows": "export class NonRetryableError extends Error {}",
};

registerHooks({
  resolve: (specifier, context, next) =>
    Object.hasOwn(modules, specifier)
      ? { url: specifier, shortCircuit: true }
      : next(specifier, context),
  load: (url, context, next) => {
    const source = modules[url];
    return source === undefined
      ? next(url, context)
      : { format: "module", source, shortCircuit: true };
  },
});
