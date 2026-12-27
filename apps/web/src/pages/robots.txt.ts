import type { APIRoute } from "astro";
import { isIndexable } from "../lib/urls.ts";

/** Opens the site to robots in production only, and gives them the sitemap. */
export const GET: APIRoute = ({ site }) => {
  const rules = isIndexable
    ? ["User-agent: *", "Allow: /", "", `Sitemap: ${new URL("/sitemap-index.xml", site).href}`]
    : ["User-agent: *", "Disallow: /"];
  return new Response(`${rules.join("\n")}\n`, { headers: { "content-type": "text/plain" } });
};
