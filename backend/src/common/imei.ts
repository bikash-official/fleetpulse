/**
 * Shared IMEI validation, Luhn checksum verification, and masking utilities.
 * Never log or persist unmasked full IMEIs in ordinary audit logs or monitoring APIs.
 */

export function normalizeImei(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'bigint' ? String(raw) : '';
  return str.replace(/\D/g, '');
}

/** Computes the 15th Luhn check digit for a 14-digit TAC+SNR prefix. */
export function computeImeiLuhnCheckDigit(prefix14: string): number {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let digit = prefix14.charCodeAt(i) - 48;
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return (10 - (sum % 10)) % 10;
}

/** True iff `imei` is exactly 15 numeric digits passing the standard IMEI Luhn checksum. */
export function isValidImei(raw: unknown): boolean {
  const digits = normalizeImei(raw);
  if (!/^\d{15}$/.test(digits)) return false;
  const expected = computeImeiLuhnCheckDigit(digits.slice(0, 14));
  return Number(digits[14]) === expected;
}

/** Masks an IMEI down to its final 4 digits (e.g. `••••1234`). */
export function maskImei(raw: string | null | undefined): string {
  if (!raw) return '—';
  const digits = raw.replace(/\s+/g, '');
  if (digits.length <= 4) return '••••';
  return `••••${digits.slice(-4)}`;
}

/**
 * Validates and returns the normalized 15-digit Luhn-valid IMEI, or throws an error message.
 * Keeps error copy safe for UI display without echoing internal state.
 */
export function parseValidImei(raw: unknown): { ok: true; imei: string } | { ok: false; reason: string } {
  const digits = normalizeImei(raw);
  if (!/^\d{15}$/.test(digits)) {
    return { ok: false, reason: 'IMEI must be exactly 15 numeric digits.' };
  }
  if (!isValidImei(digits)) {
    return { ok: false, reason: 'IMEI failed Luhn check-digit validation. Double-check the device label.' };
  }
  return { ok: true, imei: digits };
}
