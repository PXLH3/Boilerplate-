import { type CollectionEntry, getCollection } from "astro:content";
import { type Locale, locales } from "@repo/config/site";

export type Post = CollectionEntry<"blog">;

/** Splits the id of an article, such as `fr/hello`, into its language and its slug. */
export function parsePostId(id: string): { locale: Locale; slug: string } {
  const [folder, slug] = id.split("/");
  const locale = locales.find((known) => known === folder);
  if (!locale || !slug) throw new Error(`Unexpected article: ${id}`);
  return { locale, slug };
}

/** Lists the articles of a language, newest first. */
export async function getPosts(locale: Locale): Promise<Post[]> {
  const posts = await getCollection("blog", ({ id }) => parsePostId(id).locale === locale);
  return posts.sort((a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime());
}

/** Builds the static paths of the articles of a language, with the languages of each one. */
export async function getPostPaths(locale: Locale) {
  const all = await getCollection("blog");
  return (await getPosts(locale)).map((post) => {
    const { slug } = parsePostId(post.id);
    const translations = locales.filter((other) => all.some(({ id }) => id === `${other}/${slug}`));
    return { params: { slug }, props: { post, slug, translations } };
  });
}
