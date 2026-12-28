import { readFile } from "node:fs/promises";
import { defaultLocale, locales } from "@repo/config/site";

type Messages = Record<string, unknown>;

/** Names of the placeholders of a text, such as `{name}`, sorted and without duplicates. */
function getPlaceholders(text: string): string {
  const names = [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
  return [...new Set(names)].sort().join(", ");
}

/** Compares a translation with the reference language and returns one sentence per problem. */
export function findProblems(reference: Messages, translation: Messages, locale: string): string[] {
  const problems: string[] = [];
  const keys = new Set([...Object.keys(reference), ...Object.keys(translation)]);
  keys.delete("$schema");

  for (const key of keys) {
    const expected = reference[key];
    const actual = translation[key];
    if (typeof expected !== "string" || !expected.trim()) {
      problems.push(`${key}: missing or empty in ${defaultLocale}`);
    } else if (typeof actual !== "string" || !actual.trim()) {
      problems.push(`${key}: missing or empty in ${locale}`);
    } else if (getPlaceholders(expected) !== getPlaceholders(actual)) {
      problems.push(
        `${key}: {${getPlaceholders(expected)}} in ${defaultLocale}, {${getPlaceholders(actual)}} in ${locale}`,
      );
    }
  }
  return problems;
}

/**
 * Checks the texts of this SaaS against the common ones: each key either replaces a common text,
 * with the same placeholders, or starts with `saas_`, so that a text added later by the
 * boilerplate cannot be replaced by accident.
 */
export function findSaasProblems(common: Messages, saas: Messages, locale: string): string[] {
  const replaced = Object.entries(saas).filter(([key]) => key in common);
  const unknown = Object.keys(saas).filter(
    (key) => key !== "$schema" && !(key in common) && !key.startsWith("saas_"),
  );
  return [
    ...unknown.map((key) => `${key}: a text of this SaaS must start with saas_`),
    ...findProblems(
      Object.fromEntries(replaced.map(([key]) => [key, common[key]])),
      Object.fromEntries(replaced),
      `saas/${locale}.json`,
    ),
  ];
}

/** Reads a JSON file of the i18n package. */
async function readJson(path: string): Promise<Messages> {
  const url = new URL(`../packages/i18n/${path}`, import.meta.url);
  return JSON.parse(await readFile(url, "utf8")) as Messages;
}

if (import.meta.main) {
  const problems: string[] = [];
  const settings = await readJson("project.inlang/settings.json");
  if (JSON.stringify(settings.locales) !== JSON.stringify(locales)) {
    problems.push("project.inlang/settings.json and packages/config list different languages");
  }

  const reference = await readJson(`messages/${defaultLocale}.json`);
  for (const locale of locales) {
    if (locale === defaultLocale) continue;
    problems.push(...findProblems(reference, await readJson(`messages/${locale}.json`), locale));
  }

  const saasReference = await readJson(`saas/${defaultLocale}.json`);
  problems.push(...findSaasProblems(reference, saasReference, defaultLocale));
  for (const locale of locales) {
    if (locale === defaultLocale) continue;
    problems.push(...findProblems(saasReference, await readJson(`saas/${locale}.json`), locale));
  }

  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = 1;
  else console.log(`Translations are complete in ${locales.join(", ")}.`);
}
