import { defaultLocale, getEnvironment, getUrls, type Locale } from "@repo/config/site";

/** Path of a page in a language: English at the root, French under `/fr`. */
export function getPath(path: string, locale: Locale): string {
  if (locale === defaultLocale) return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

/** Address of a page of the app. It carries the language, so that the visitor keeps it. */
export function getAppUrl(path: string, locale: Locale): string {
  return `${getUrls(getEnvironment(import.meta.env.MODE)).app}${path}?lang=${locale}`;
}

/** Tells if search engines may index this build. Staging must never compete with production. */
export const isIndexable = getEnvironment(import.meta.env.MODE) === "production";
