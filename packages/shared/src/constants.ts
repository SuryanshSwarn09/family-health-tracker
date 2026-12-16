export const HEALTH_DISCLAIMER =
  'This app records information you enter and estimates medicine use. It does not replace advice from your doctor or pharmacist. In an emergency, call your local emergency number.';

export const PAUSE_DISCLAIMER =
  "Pausing here only stops automatic tracking. Follow your doctor's instructions about stopping or restarting this medicine.";

export const EMERGENCY_CALL_MESSAGE =
  'Please call your local emergency number now.';

export const ROLES = ['patient', 'caregiver', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const TEXT_SIZES = ['standard', 'large', 'xl'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const EMERGENCY_SYMPTOMS = [
  'chest_pain',
  'trouble_breathing',
  'fainting',
  'confusion',
  'weakness_one_side',
] as const;

export const COMMON_SYMPTOMS = [
  'dizziness',
  'headache',
  'nausea',
  'swelling_feet_legs',
  'trouble_sleeping',
  'other',
] as const;

export const ALERT_TYPES = [
  'low_stock',
  'critical_stock',
  'empty_stock',
  'stock_shortfall',
  'missed_dose_reported',
  'pill_count_mismatch',
  'out_of_range_vital',
  'symptom_reported',
  'expiry_approaching',
  'monthly_report_ready',
  'monthly_report_failed',
  'report_integrity_failed',
  'report_retention_reminder',
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_SEVERITIES = ['info', 'warning', 'critical'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const NOTIFICATION_CHANNELS = ['in_app', 'email', 'sms', 'whatsapp'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export interface BpThresholds {
  elevatedSysMin: number;
  elevatedSysMax: number;
  stage1SysMin: number;
  stage1DiaMin: number;
  stage2SysMin: number;
  stage2DiaMin: number;
  crisisSysAbove: number;
  crisisDiaAbove: number;
}

export const DEFAULT_BP_THRESHOLDS: BpThresholds = {
  elevatedSysMin: 120,
  elevatedSysMax: 129,
  stage1SysMin: 130,
  stage1DiaMin: 80,
  stage2SysMin: 140,
  stage2DiaMin: 90,
  crisisSysAbove: 180,
  crisisDiaAbove: 120,
};

export interface PreferredUnits {
  bloodSugar: 'mg/dL' | 'mmol/L';
  weight: 'kg' | 'lb';
  temperature: 'C' | 'F';
}

export const DEFAULT_PREFERRED_UNITS: PreferredUnits = {
  bloodSugar: 'mg/dL',
  weight: 'kg',
  temperature: 'C',
};

export interface NotificationPrefs {
  channels: {
    in_app: boolean;
    email: boolean;
    sms: boolean;
    whatsapp: boolean;
  };
  types: Record<AlertType, boolean>;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  channels: {
    in_app: true,
    email: true,
    sms: false,
    whatsapp: false,
  },
  types: {
    low_stock: true,
    critical_stock: true,
    empty_stock: true,
    stock_shortfall: true,
    missed_dose_reported: true,
    pill_count_mismatch: true,
    out_of_range_vital: true,
    symptom_reported: true,
    expiry_approaching: true,
    monthly_report_ready: true,
    monthly_report_failed: true,
    report_integrity_failed: true,
    report_retention_reminder: true,
  },
};

export const PASSWORD_MIN_LENGTH = 10;
export const DEFAULT_MAX_FAMILY_MEMBERS = 4;
export const DEFAULT_GRACE_MINUTES = 60;
export const DEFAULT_CORRECTION_WINDOW_DAYS = 7;
export const DEFAULT_REORDER_DAYS = 7;
export const DEFAULT_CRITICAL_STOCK_DAYS = 2;
export const DEFAULT_EXPIRY_WARNING_DAYS = 30;
export const REPORT_TRASH_RETENTION_DAYS = 30;
export const RETENTION_WARNING_LEAD_DAYS = 30;
