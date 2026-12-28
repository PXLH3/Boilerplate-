import { defaultLocale, getEnvironment, getUrls } from "@repo/config/site";
import { getLocale } from "@repo/i18n/runtime";

/** Address of a page of the public site, in the language of the visitor. */
export function getSiteUrl(path: string): string {
  const locale = getLocale();
  const prefix = locale === defaultLocale ? "" : `/${locale}`;
  return `${getUrls(getEnvironment(import.meta.env.MODE)).web}${prefix}${path}`;
}
