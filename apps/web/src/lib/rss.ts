import rss from "@astrojs/rss";
import { type Locale, site } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import type { APIContext } from "astro";
import { getPosts, parsePostId } from "./blog.ts";
import { getPath } from "./urls.ts";

/** Builds the RSS feed of a language. */
export async function buildFeed(context: APIContext, locale: Locale): Promise<Response> {
  if (!context.site) throw new Error("`site` is missing in astro.config.mjs");
  const posts = await getPosts(locale);
  return rss({
    title: m.blog_title({ name: site.name }, { locale }),
    description: m.blog_description({ name: site.name }, { locale }),
    site: context.site,
    trailingSlash: false,
    customData: `<language>${locale}</language>`,
    items: posts.map(({ id, data }) => ({
      title: data.title,
      description: data.description,
      pubDate: data.publishedAt,
      link: getPath(`/blog/${parsePostId(id).slug}`, locale),
    })),
  });
}
