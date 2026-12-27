interface ViteConfig {
  server?: { fs?: { deny?: string[] } };
}

/**
 * Vite plugin for `cf dev` and `astro dev`. The Cloudflare plugin forbids serving every file that
 * `cloudflare.config.ts` imports, which would block this package although the pages and the API
 * need it. Nothing in this package is secret, so its files are removed from the forbidden list.
 */
export const allowSharedConfig = {
  name: "allow-shared-config",
  // Runs after the Cloudflare plugin, whatever the order of the plugins.
  enforce: "post" as const,
  config(config: ViteConfig) {
    const fs = config.server?.fs;
    if (fs?.deny) fs.deny = fs.deny.filter((path) => !path.includes("/packages/config/src/"));
  },
};
