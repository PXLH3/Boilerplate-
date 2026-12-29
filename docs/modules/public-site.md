---

summary: Static pages built for search engines: home, pricing, blog and legal pages, in English and French.
code: apps/web/src/pages/, apps/web/src/views/, apps/web/src/layouts/, apps/web/src/components/Seo.astro, apps/web/src/components/Header.astro, apps/web/src/components/Footer.astro, apps/web/src/lib/, apps/web/src/content.config.ts
---

# Public site

Astro builds every page as complete HTML, without a database and with as little JavaScript as possible.

- English is at the root and French under `/fr/`, with the same slugs. `Seo.astro` writes the title, the description, the canonical address and the `hreflang` links. Staging asks search engines not to index it.
- An article is a file in `content/blog/<language>/<slug>.md`, with a title of 70 characters at most and a description of 170. Two files with the same slug are translations of each other. An article in one language only has no `hreflang` link.
- The pricing page reads `plans.ts` and `commerce.ts`.
- The legal pages adapt to the modules that are on. They show a warning until `site.legal.reviewed` is true.

## Settings

- `site.ts`: name, domain, legal notice. The home page and the menu of a SaaS are in `apps/web/src/saas`.

## Limits

- The legal texts are models: a lawyer must complete them.
