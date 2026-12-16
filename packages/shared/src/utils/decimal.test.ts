import { describe, expect, it } from 'vitest';
import { roundQty, safeJsonParse, toNumber } from './decimal.js';

describe('decimal helpers', () => {
  it('converts strings, numbers, and Decimal-like objects safely', () => {
    expect(toNumber('0.5')).toBe(0.5);
    expect(toNumber({ toString: () => '12.2500' })).toBe(12.25);
    expect(toNumber(null)).toBe(0);
    expect(toNumber(undefined)).toBe(0);
  });

  it('rounds fractional doses cleanly without IEEE-754 drift', () => {
    expect(roundQty(0.1 + 0.2)).toBe(0.3);
    expect(roundQty(1.23456, 2)).toBe(1.23);
  });

  it('falls back safely on invalid JSON', () => {
    expect(safeJsonParse('{bad json', { ok: false })).toEqual({ ok: false });
    expect(safeJsonParse('{"ok":true}', { ok: false })).toEqual({ ok: true });
  });
});
