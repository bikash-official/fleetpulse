/**
 * Australian compliance helpers for FleetPulse (ap-southeast-2 launch market).
 */

const ABN_WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];

/**
 * Validates an Australian Business Number (ABN) using the official ATO modulus-89 checksum.
 */
export function isValidAbn(raw: string): boolean {
  const digits = raw.replace(/\s+/g, '');
  if (!/^\d{11}$/.test(digits)) {
    return false;
  }
  const nums = digits.split('').map(Number);
  nums[0] -= 1;
  const weightedSum = nums.reduce((sum, n, idx) => sum + n * ABN_WEIGHTS[idx], 0);
  return weightedSum % 89 === 0;
}

export function formatAbn(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length !== 11) return raw.trim();
  return `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8, 11)}`;
}

/**
 * Calculates Australian 10% GST breakdown from a GST-exclusive AUD subtotal.
 */
export function calculateAuGst(subtotalAud: number, gstRate: number = 0.1) {
  const subtotal = Number(subtotalAud.toFixed(2));
  const gst = Number((subtotal * gstRate).toFixed(2));
  const total = Number((subtotal + gst).toFixed(2));
  return { subtotalAud: subtotal, gstAud: gst, totalAud: total, gstRate };
}

export interface NhvrViolationCheck {
  type: 'MAX_DRIVE' | 'MAX_WORK' | 'MIN_REST';
  severity: 'HIGH' | 'CRITICAL';
  description: string;
}

/**
 * Evaluates NHVR fatigue limits: max 12h driving, max 14h work shift, minimum 8h continuous rest.
 */
export function evaluateNhvrFatigue(
  driveHours: number,
  workHours: number,
  restHours: number,
): NhvrViolationCheck[] {
  const violations: NhvrViolationCheck[] = [];
  if (driveHours > 12) {
    violations.push({
      type: 'MAX_DRIVE',
      severity: driveHours > 13 ? 'CRITICAL' : 'HIGH',
      description: `Exceeded NHVR 12h maximum drive limit (${driveHours.toFixed(1)}h logged).`,
    });
  }
  if (workHours > 14) {
    violations.push({
      type: 'MAX_WORK',
      severity: workHours > 15 ? 'CRITICAL' : 'HIGH',
      description: `Exceeded NHVR 14h maximum work limit (${workHours.toFixed(1)}h logged).`,
    });
  }
  if (restHours < 8) {
    violations.push({
      type: 'MIN_REST',
      severity: restHours < 7 ? 'CRITICAL' : 'HIGH',
      description: `Continuous rest below NHVR 8h minimum (${restHours.toFixed(1)}h logged).`,
    });
  }
  return violations;
}

/**
 * Password strength rule check for AU enterprise security compliance.
 */
export function validatePasswordStrength(password: string): string | null {
  if (!password || password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one digit.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one symbol.';
  }
  return null;
}
