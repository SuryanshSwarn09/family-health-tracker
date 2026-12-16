import { DEFAULT_BP_THRESHOLDS, type BpThresholds } from '../constants.js';

export type BpCategory = 'normal' | 'elevated' | 'stage1' | 'stage2' | 'crisis';

export interface BpClassification {
  category: BpCategory;
  label: string;
  isCrisis: boolean;
  message: string;
  emergencyNote: string | null;
}

export const BP_CRISIS_MESSAGE =
  'This blood pressure reading is in the hypertensive crisis range. Please contact a doctor right now.';

export const BP_CRISIS_EMERGENCY_NOTE =
  'If chest pain, shortness of breath, weakness, confusion, or vision changes are present, seek emergency care immediately.';

/**
 * Classifies a blood pressure reading using configurable AHA 2017 thresholds.
 * Crisis is always evaluated first so elevated/stage logic can never mask it.
 */
export function classifyBloodPressure(
  systolic: number,
  diastolic: number,
  thresholds: BpThresholds = DEFAULT_BP_THRESHOLDS,
): BpClassification {
  if (systolic > thresholds.crisisSysAbove || diastolic > thresholds.crisisDiaAbove) {
    return {
      category: 'crisis',
      label: 'Hypertensive crisis',
      isCrisis: true,
      message: BP_CRISIS_MESSAGE,
      emergencyNote: BP_CRISIS_EMERGENCY_NOTE,
    };
  }

  if (systolic >= thresholds.stage2SysMin || diastolic >= thresholds.stage2DiaMin) {
    return {
      category: 'stage2',
      label: 'High (Stage 2)',
      isCrisis: false,
      message: 'Reading is in the Stage 2 high blood pressure range based on your configured thresholds.',
      emergencyNote: null,
    };
  }

  if (systolic >= thresholds.stage1SysMin || diastolic >= thresholds.stage1DiaMin) {
    return {
      category: 'stage1',
      label: 'High (Stage 1)',
      isCrisis: false,
      message: 'Reading is in the Stage 1 high blood pressure range based on your configured thresholds.',
      emergencyNote: null,
    };
  }

  if (
    systolic >= thresholds.elevatedSysMin &&
    systolic <= thresholds.elevatedSysMax &&
    diastolic < thresholds.stage1DiaMin
  ) {
    return {
      category: 'elevated',
      label: 'Elevated',
      isCrisis: false,
      message: 'Reading is in the elevated range based on your configured thresholds.',
      emergencyNote: null,
    };
  }

  // Defensive handling if custom doctor thresholds leave a gap between elevatedSysMax and stage1SysMin
  if (systolic > thresholds.elevatedSysMax && diastolic < thresholds.stage1DiaMin) {
    return {
      category: 'elevated',
      label: 'Elevated',
      isCrisis: false,
      message: 'Reading is in the elevated range based on your configured thresholds.',
      emergencyNote: null,
    };
  }

  return {
    category: 'normal',
    label: 'Normal',
    isCrisis: false,
    message: 'Reading is within the normal range based on your configured thresholds.',
    emergencyNote: null,
  };
}
