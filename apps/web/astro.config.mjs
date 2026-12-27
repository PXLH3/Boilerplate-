import cloudflare from "@astrojs/cloudflare";
import sitemap from "@astrojs/sitemap";
import { defaultLocale, getUrls, locales } from "@repo/config/site";
import { allowSharedConfig } from "@repo/config/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  // Always the production address: canonical links must never point to staging.
  site: getUrls("production").web,
  output: "static",
  trailingSlash: "never",
  build: { format: "file" },
  i18n: { defaultLocale, locales: [...locales], routing: { prefixDefaultLocale: false } },
  session: false,
  adapter: cloudflare({ imageService: "compile" }),
  integrations: [sitemap()],
  vite: { plugins: [tailwindcss(), allowSharedConfig] },
});
