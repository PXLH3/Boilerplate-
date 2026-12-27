import { type Locale, locales } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Select } from "@repo/ui/input";

interface LanguageSelectProps {
  onSelect: (locale: Locale) => void;
  disabled?: boolean;
}

/** Language choice. Each language is written in its own words. */
export function LanguageSelect({ onSelect, disabled }: LanguageSelectProps) {
  return (
    <Select
      aria-label={m.language_label()}
      className="w-auto"
      value={getLocale()}
      disabled={disabled}
      onChange={(event) => {
        const locale = locales.find((known) => known === event.target.value);
        if (locale) onSelect(locale);
      }}
    >
      {locales.map((locale) => (
        <option key={locale} value={locale} lang={locale}>
          {m.language_name({}, { locale })}
        </option>
      ))}
    </Select>
  );
}
