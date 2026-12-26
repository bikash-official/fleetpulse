import { describe, expect, it } from 'vitest';
import {
  calculateAuGst,
  evaluateNhvrFatigue,
  formatAbn,
  isValidAbn,
  validatePasswordStrength,
} from './au-compliance.js';

describe('AU Compliance helpers', () => {
  it('validates official ATO ABN modulus-89 checksums', () => {
    expect(isValidAbn('51 824 753 556')).toBe(true);
    expect(isValidAbn('51824753556')).toBe(true);
    expect(isValidAbn('51 824 753 557')).toBe(false);
    expect(isValidAbn('123')).toBe(false);
    expect(formatAbn('51824753556')).toBe('51 824 753 556');
  });

  it('computes 10% Australian GST accurately', () => {
    expect(calculateAuGst(1499)).toEqual({
      subtotalAud: 1499,
      gstAud: 149.9,
      totalAud: 1648.9,
      gstRate: 0.1,
    });
  });

  it('flags NHVR fatigue violations (12h drive / 14h work / 8h rest)', () => {
    expect(evaluateNhvrFatigue(10, 12, 9)).toHaveLength(0);
    const v = evaluateNhvrFatigue(12.8, 14.6, 6.5);
    expect(v.map((x) => x.type)).toEqual(['MAX_DRIVE', 'MAX_WORK', 'MIN_REST']);
  });

  it('enforces strong password rules', () => {
    expect(validatePasswordStrength('weak')).not.toBeNull();
    expect(validatePasswordStrength('FleetPulse!2026')).toBeNull();
  });
});
