import type { APIRoute } from "astro";
import { buildFeed } from "../../lib/rss.ts";

export const GET: APIRoute = (context) => buildFeed(context, "fr");
