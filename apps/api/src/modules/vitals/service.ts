import type { Prisma, PrismaClient } from '@prisma/client';
import {
  BP_PULSE_PLAUSIBLE,
  BP_SECONDARY_PLAUSIBLE,
  BUILTIN_VITAL_TYPES,
  DEFAULT_BP_THRESHOLDS,
  DEFAULT_PREFERRED_UNITS,
  classifyBloodPressure,
  convertVitalValue,
  displayUnitLabel,
  getAllowedUnitsForKey,
  getPreferredUnitForKey,
  normalizeUnit,
  safeJsonParse,
  type BpThresholds,
  type PreferredUnits,
  type VitalReadingDto,
  type VitalTypeDto,
} from '@fht/shared';

type DbClient = PrismaClient | Prisma.TransactionClient;

export async function ensureBuiltinVitalTypes(
  db: DbClient,
  familyGroupId: string,
  patientId: string,
): Promise<void> {
  const existing = await db.vitalType.findMany({
    where: { patientId, isBuiltin: true },
    select: { key: true },
  });
  const existingKeys = new Set(existing.map((v) => v.key));

  for (const def of BUILTIN_VITAL_TYPES) {
    if (!existingKeys.has(def.key)) {
      await db.vitalType.create({
        data: {
          familyGroupId,
          patientId,
          key: def.key,
          name: def.name,
          unit: def.unit,
          minPlausible: def.minPlausible,
          maxPlausible: def.maxPlausible,
          normalMin: def.normalMin,
          normalMax: def.normalMax,
          isBuiltin: true,
          isActive: true,
        },
      });
    }
  }
}

export function slugifyVitalKey(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `custom_${base || 'vital'}`;
}

export function parsePatientVitalsConfig(profile: {
  bpThresholdsJson: string;
  preferredUnitsJson: string;
}): { bpThresholds: BpThresholds; preferredUnits: PreferredUnits } {
  return {
    bpThresholds: safeJsonParse<BpThresholds>(profile.bpThresholdsJson, DEFAULT_BP_THRESHOLDS),
    preferredUnits: safeJsonParse<PreferredUnits>(profile.preferredUnitsJson, DEFAULT_PREFERRED_UNITS),
  };
}

export function mapVitalTypeDto(
  row: {
    id: string;
    key: string;
    name: string;
    unit: string;
    minPlausible: number;
    maxPlausible: number;
    normalMin: number | null;
    normalMax: number | null;
    isBuiltin: boolean;
    isActive: boolean;
  },
  preferredUnits: PreferredUnits,
): VitalTypeDto {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    unit: row.unit,
    allowedUnits: getAllowedUnitsForKey(row.key, row.unit),
    preferredUnit: getPreferredUnitForKey(row.key, preferredUnits, row.unit),
    minPlausible: row.minPlausible,
    maxPlausible: row.maxPlausible,
    normalMin: row.normalMin,
    normalMax: row.normalMax,
    isBuiltin: row.isBuiltin,
    isActive: row.isActive,
  };
}

export function mapVitalReadingDto(
  row: {
    id: string;
    vitalTypeId: string;
    valuePrimary: number;
    valueSecondary: number | null;
    pulse: number | null;
    unit: string;
    measuredAt: Date;
    context: string | null;
    notes: string | null;
    outOfRangeConfirm: boolean;
    recordedBy: string;
    createdAt: Date;
    updatedAt: Date;
    vitalType: { key: string; name: string; unit: string };
  },
  userNameMap: Map<string, string>,
  bpThresholds: BpThresholds,
  preferredUnits: PreferredUnits,
): VitalReadingDto {
  const preferredUnit = getPreferredUnitForKey(row.vitalType.key, preferredUnits, row.vitalType.unit);
  const displayValuePrimary = convertVitalValue(row.valuePrimary, row.unit, preferredUnit);
  const bpClassification =
    row.vitalType.key === 'blood_pressure' && row.valueSecondary !== null
      ? classifyBloodPressure(row.valuePrimary, row.valueSecondary, bpThresholds)
      : null;

  return {
    id: row.id,
    vitalTypeId: row.vitalTypeId,
    vitalKey: row.vitalType.key,
    vitalName: row.vitalType.name,
    valuePrimary: row.valuePrimary,
    valueSecondary: row.valueSecondary,
    pulse: row.pulse,
    unit: row.unit,
    displayValuePrimary,
    displayUnit: displayUnitLabel(preferredUnit),
    measuredAt: row.measuredAt.toISOString(),
    context: row.context,
    notes: row.notes,
    outOfRangeConfirm: row.outOfRangeConfirm,
    recordedBy: row.recordedBy,
    recordedByName: userNameMap.get(row.recordedBy) ?? 'Family member',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    bpClassification,
  };
}

export function checkPlausibleRange(params: {
  vitalType: { key: string; name: string; unit: string; minPlausible: number; maxPlausible: number };
  valuePrimary: number;
  valueSecondary: number | null;
  pulse: number | null;
  unit: string;
}): string[] {
  const warnings: string[] = [];
  const { vitalType, valuePrimary, valueSecondary, pulse, unit } = params;

  const canonicalPrimary = convertVitalValue(valuePrimary, unit, vitalType.unit);
  if (canonicalPrimary < vitalType.minPlausible || canonicalPrimary > vitalType.maxPlausible) {
    const labelUnit = displayUnitLabel(unit);
    const minDisp = convertVitalValue(vitalType.minPlausible, vitalType.unit, unit);
    const maxDisp = convertVitalValue(vitalType.maxPlausible, vitalType.unit, unit);
    const prefix = vitalType.key === 'blood_pressure' ? 'Systolic' : vitalType.name;
    warnings.push(`${prefix} value ${valuePrimary} ${labelUnit} is outside the usual range (${minDisp}–${maxDisp} ${labelUnit}).`);
  }

  if (vitalType.key === 'blood_pressure') {
    if (valueSecondary !== null) {
      if (valueSecondary < BP_SECONDARY_PLAUSIBLE.min || valueSecondary > BP_SECONDARY_PLAUSIBLE.max) {
        warnings.push(
          `Diastolic value ${valueSecondary} mmHg is outside the usual range (${BP_SECONDARY_PLAUSIBLE.min}–${BP_SECONDARY_PLAUSIBLE.max} mmHg).`,
        );
      }
      if (valueSecondary >= valuePrimary) {
        warnings.push('Diastolic pressure is usually lower than systolic pressure. Please double-check both numbers.');
      }
    }
    if (pulse !== null && (pulse < BP_PULSE_PLAUSIBLE.min || pulse > BP_PULSE_PLAUSIBLE.max)) {
      warnings.push(
        `Pulse value ${pulse} bpm is outside the usual range (${BP_PULSE_PLAUSIBLE.min}–${BP_PULSE_PLAUSIBLE.max} bpm).`,
      );
    }
  }

  return warnings;
}

export function resolveValidUnit(vitalKey: string, defaultUnit: string, requestedUnit?: string): string {
  const allowed = getAllowedUnitsForKey(vitalKey, defaultUnit).map(normalizeUnit);
  if (!requestedUnit) return normalizeUnit(defaultUnit);
  const norm = normalizeUnit(requestedUnit);
  return allowed.includes(norm) ? norm : '';
}

export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}
