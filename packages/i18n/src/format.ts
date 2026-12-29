import type { Locale } from "@repo/config/site";

/** Formats an amount in cents. The decimals disappear for a round price, such as 19 €. */
export function formatMoney(cents: number, currency: string, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    trailingZeroDisplay: "stripIfInteger",
  }).format(cents / 100);
}

/** Formats a day, such as "26 December 2026". */
export function formatDate(date: Date | string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(date));
}

/** Formats a day and a time in the time zone of the reader. */
export function formatDateTime(date: Date | string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(date),
  );
}

/**
 * Formats a legally meaningful moment, such as "29 December 2026 at 15:04 GMT+1". It always shows
 * the time of Paris with its offset, because the server does not know the zone of the reader.
 */
export function formatMoment(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/Paris",
    timeZoneName: "short",
  }).format(date);
}

/** Formats a share between 0 and 1. A missing rate becomes a dash. */
export function formatPercent(rate: number | null, locale: Locale): string {
  if (rate === null) return "–";
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(rate);
}

const byteUnits = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;

/** Formats a size with the largest suitable unit, such as "10 GB" or "10 Go". */
export function formatBytes(bytes: number, locale: Locale): string {
  const power = bytes < 1 ? 0 : Math.floor(Math.log(bytes) / Math.log(1024));
  const index = Math.min(power, byteUnits.length - 1);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: byteUnits[index],
    unitDisplay: "short",
    maximumFractionDigits: 1,
  }).format(bytes / 1024 ** index);
}
