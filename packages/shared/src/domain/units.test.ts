import { describe, expect, it } from 'vitest';
import { convertVitalValue, displayUnitLabel, normalizeUnit } from './units.js';

describe('vital unit conversion helpers', () => {
  it('converts blood sugar between mg/dL and mmol/L', () => {
    expect(convertVitalValue(180.182, 'mg/dL', 'mmol/L')).toBe(10);
    expect(convertVitalValue(6.0, 'mmol/L', 'mg/dL')).toBe(108.1);
  });

  it('converts weight between kg and lb', () => {
    expect(convertVitalValue(70, 'kg', 'lb')).toBe(154.3);
    expect(convertVitalValue(154.3, 'lb', 'kg')).toBe(70);
  });

  it('converts temperature between C and F', () => {
    expect(convertVitalValue(37, 'C', 'F')).toBe(98.6);
    expect(convertVitalValue(98.6, 'F', 'C')).toBe(37);
  });

  it('normalizes and formats unit labels', () => {
    expect(normalizeUnit('°F')).toBe('F');
    expect(normalizeUnit('mg/dl')).toBe('mg/dL');
    expect(displayUnitLabel('C')).toBe('°C');
  });
});
