import type { Locale } from "@repo/config/site";

/** Link of the main menu of the public site. */
interface SaasLink {
  /** Path without its language, such as `/guides`. */
  path: string;
  label: (locale: Locale) => string;
}

/** Links to the pages of this SaaS only, first in the menu. Add the pages in `src/pages`. */
export const saasLinks: SaasLink[] = [];
