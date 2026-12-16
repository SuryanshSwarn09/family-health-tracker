import type { PreferredUnits } from '../constants.js';
import { roundQty } from '../utils/decimal.js';

const MMOL_TO_MGDL = 18.0182;
const KG_TO_LB = 2.2046226218;

export function normalizeUnit(unit: string): string {
  const u = unit.trim();
  if (u === '°C' || u === 'degC' || u.toLowerCase() === 'c') return 'C';
  if (u === '°F' || u === 'degF' || u.toLowerCase() === 'f') return 'F';
  if (u.toLowerCase() === 'mg/dl') return 'mg/dL';
  if (u.toLowerCase() === 'mmol/l') return 'mmol/L';
  if (u.toLowerCase() === 'kg' || u.toLowerCase() === 'kgs') return 'kg';
  if (u.toLowerCase() === 'lb' || u.toLowerCase() === 'lbs') return 'lb';
  return u;
}

export function displayUnitLabel(unit: string): string {
  const norm = normalizeUnit(unit);
  if (norm === 'C') return '°C';
  if (norm === 'F') return '°F';
  return norm;
}

export function convertVitalValue(value: number, fromUnitRaw: string, toUnitRaw: string): number {
  const from = normalizeUnit(fromUnitRaw);
  const to = normalizeUnit(toUnitRaw);
  if (from === to) return value;

  // Blood sugar
  if (from === 'mg/dL' && to === 'mmol/L') {
    return roundQty(value / MMOL_TO_MGDL, 2);
  }
  if (from === 'mmol/L' && to === 'mg/dL') {
    return roundQty(value * MMOL_TO_MGDL, 1);
  }

  // Weight
  if (from === 'kg' && to === 'lb') {
    return roundQty(value * KG_TO_LB, 1);
  }
  if (from === 'lb' && to === 'kg') {
    return roundQty(value / KG_TO_LB, 1);
  }

  // Temperature
  if (from === 'C' && to === 'F') {
    return roundQty((value * 9) / 5 + 32, 1);
  }
  if (from === 'F' && to === 'C') {
    return roundQty(((value - 32) * 5) / 9, 1);
  }

  return value;
}

export function getPreferredUnitForKey(key: string, preferred: PreferredUnits, fallbackUnit: string): string {
  if (key === 'blood_sugar') return preferred.bloodSugar;
  if (key === 'weight') return preferred.weight;
  if (key === 'temperature') return preferred.temperature;
  return fallbackUnit;
}

export function getAllowedUnitsForKey(key: string, defaultUnit: string): string[] {
  if (key === 'blood_sugar') return ['mg/dL', 'mmol/L'];
  if (key === 'weight') return ['kg', 'lb'];
  if (key === 'temperature') return ['C', 'F'];
  return [defaultUnit];
}
