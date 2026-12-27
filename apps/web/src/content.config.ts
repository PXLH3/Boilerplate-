import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/**
 * Blog articles, in `content/blog/<language>/<slug>.md`. Two files with the same slug are
 * translations of each other. An article may exist in one language only.
 */
const blog = defineCollection({
  loader: glob({ pattern: "{en,fr}/*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string().max(70),
    description: z.string().max(170),
    publishedAt: z.date(),
    updatedAt: z.date().optional(),
  }),
});

export const collections = { blog };
