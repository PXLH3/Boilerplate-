import { type Locale, locales } from "@repo/config/site";

/**
 * Reads the language that the public site adds to its links as `?lang=`, and the address without
 * it. The parameter must not stay in the address: read again after each reload, it would undo the
 * choice of the visitor, and fight the language of the account in an endless reload.
 */
export function readAskedLocale(href: string): { locale: Locale | undefined; href: string } {
  const url = new URL(href);
  const asked = url.searchParams.get("lang");
  if (asked === null) return { locale: undefined, href };
  url.searchParams.delete("lang");
  return { locale: locales.find((known) => known === asked), href: url.href };
}
