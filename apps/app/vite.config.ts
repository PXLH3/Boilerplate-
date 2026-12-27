import { cloudflare } from "@cloudflare/vite-plugin";
import { site } from "@repo/config/site";
import { allowSharedConfig } from "@repo/config/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Puts the name of the SaaS in the title of `index.html`, which cannot import it. */
const htmlName: Plugin = {
  name: "html-name",
  transformIndexHtml: (html) => html.replace("%APP_NAME%", site.name),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), htmlName, cloudflare(), allowSharedConfig],
  server: { port: 5173, strictPort: true },
});
