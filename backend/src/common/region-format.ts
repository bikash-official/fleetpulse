export type DistanceUnitSystem = 'METRIC' | 'IMPERIAL';
export type DateDisplayFormat = 'DMY' | 'MDY' | 'YMD';

export interface RegionFormatConfig {
  timezone: string;
  locale: string;
  units: DistanceUnitSystem;
  currency: string;
  dateFormat: DateDisplayFormat;
  taxRate: number;
  taxLabel: string;
}

const KM_TO_MILES = 0.621371;
const LITERS_TO_US_GAL = 0.264172;

export const REGION_PRESETS: Record<string, RegionFormatConfig> = {
  AU: { timezone: 'Australia/Sydney', locale: 'en-AU', units: 'METRIC', currency: 'AUD', dateFormat: 'DMY', taxRate: 0.1, taxLabel: 'GST' },
  NP: { timezone: 'Asia/Kathmandu', locale: 'en-NP', units: 'METRIC', currency: 'NPR', dateFormat: 'DMY', taxRate: 0.13, taxLabel: 'VAT' },
  IN: { timezone: 'Asia/Kolkata', locale: 'en-IN', units: 'METRIC', currency: 'INR', dateFormat: 'DMY', taxRate: 0.18, taxLabel: 'GST' },
  US: { timezone: 'America/New_York', locale: 'en-US', units: 'IMPERIAL', currency: 'USD', dateFormat: 'MDY', taxRate: 0, taxLabel: 'Tax' },
  GB: { timezone: 'Europe/London', locale: 'en-GB', units: 'IMPERIAL', currency: 'GBP', dateFormat: 'DMY', taxRate: 0.2, taxLabel: 'VAT' },
  EU: { timezone: 'UTC', locale: 'en-IE', units: 'METRIC', currency: 'EUR', dateFormat: 'DMY', taxRate: 0, taxLabel: 'VAT' },
};

/**
 * Converts a stored UTC ISO timestamp into a tenant-configured local display string.
 * Stored timestamps always remain UTC in PostgreSQL.
 */
export function formatTimestampForRegion(
  isoUtc: string | Date,
  config: Pick<RegionFormatConfig, 'timezone' | 'locale'>,
): string {
  const date = typeof isoUtc === 'string' ? new Date(isoUtc) : isoUtc;
  if (Number.isNaN(date.getTime())) return 'N/A';
  try {
    return new Intl.DateTimeFormat(config.locale, {
      timeZone: config.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  }
}

export function formatDistance(km: number, units: DistanceUnitSystem): { value: number; unit: 'km' | 'mi' } {
  if (!Number.isFinite(km)) return { value: 0, unit: units === 'IMPERIAL' ? 'mi' : 'km' };
  return units === 'IMPERIAL'
    ? { value: Number((km * KM_TO_MILES).toFixed(2)), unit: 'mi' }
    : { value: Number(km.toFixed(2)), unit: 'km' };
}

export function formatSpeed(kmh: number, units: DistanceUnitSystem): { value: number; unit: 'km/h' | 'mph' } {
  if (!Number.isFinite(kmh)) return { value: 0, unit: units === 'IMPERIAL' ? 'mph' : 'km/h' };
  return units === 'IMPERIAL'
    ? { value: Number((kmh * KM_TO_MILES).toFixed(1)), unit: 'mph' }
    : { value: Number(kmh.toFixed(1)), unit: 'km/h' };
}

export function formatVolume(liters: number, units: DistanceUnitSystem): { value: number; unit: 'L' | 'gal' } {
  if (!Number.isFinite(liters)) return { value: 0, unit: units === 'IMPERIAL' ? 'gal' : 'L' };
  return units === 'IMPERIAL'
    ? { value: Number((liters * LITERS_TO_US_GAL).toFixed(2)), unit: 'gal' }
    : { value: Number(liters.toFixed(2)), unit: 'L' };
}

export function computeRegionalTax(subtotal: number, taxRate: number, taxLabel = 'Tax') {
  const safeSubtotal = Number.isFinite(subtotal) ? Math.max(0, subtotal) : 0;
  const safeRate = Number.isFinite(taxRate) ? Math.min(1, Math.max(0, taxRate)) : 0;
  const taxAmount = Number((safeSubtotal * safeRate).toFixed(2));
  return {
    subtotal: Number(safeSubtotal.toFixed(2)),
    taxRate: safeRate,
    taxLabel,
    taxAmount,
    total: Number((safeSubtotal + taxAmount).toFixed(2)),
  };
}
