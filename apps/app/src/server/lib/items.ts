import type { Locale } from "@repo/config/site";
import { planNames, productNames } from "@repo/i18n/names";

/** Translated name of a plan or a product. Falls back to its id once it is no longer sold. */
export function getItemName(item: string, locale: Locale): string {
  const names: Partial<Record<string, (input: object, options: { locale: Locale }) => string>> = {
    ...planNames,
    ...productNames,
  };
  return names[item]?.({}, { locale }) ?? item;
}
