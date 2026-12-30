export const AU_LOCALE = "en-AU";
export const AU_TIMEZONE = "Australia/Sydney";

const auDateTime24Fmt = new Intl.DateTimeFormat(AU_LOCALE, {
  timeZone: AU_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZoneName: "short",
});

const auDateTime12Fmt = new Intl.DateTimeFormat(AU_LOCALE, {
  timeZone: AU_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZoneName: "short",
});

const auDateFmt = new Intl.DateTimeFormat(AU_LOCALE, {
  timeZone: AU_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const auTimeFmt = new Intl.DateTimeFormat(AU_LOCALE, {
  timeZone: AU_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZoneName: "short",
});

function toValidDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Formats as "30/12/2026, 14:45 AEDT" (Australia/Sydney, DD/MM/YYYY, 24-hour). */
export function formatAuDateTime(value: string | number | Date | null | undefined, fallback = "—"): string {
  const d = toValidDate(value);
  return d ? auDateTime24Fmt.format(d) : fallback;
}

/** Formats as "30/12/2026, 2:45 pm AEDT" (Australia/Sydney, DD/MM/YYYY, 12-hour). */
export function formatAuDateTime12h(value: string | number | Date | null | undefined, fallback = "—"): string {
  const d = toValidDate(value);
  return d ? auDateTime12Fmt.format(d) : fallback;
}

/** Formats as "30/12/2026" (Australia/Sydney, DD/MM/YYYY). */
export function formatAuDate(value: string | number | Date | null | undefined, fallback = "—"): string {
  const d = toValidDate(value);
  return d ? auDateFmt.format(d) : fallback;
}

/** Formats as "14:45 AEDT" (Australia/Sydney, 24-hour). */
export function formatAuTime(value: string | number | Date | null | undefined, fallback = "—"): string {
  const d = toValidDate(value);
  return d ? auTimeFmt.format(d) : fallback;
}
