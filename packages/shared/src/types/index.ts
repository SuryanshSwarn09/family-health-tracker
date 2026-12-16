import type { BpThresholds, NotificationPrefs, PreferredUnits, Role, TextSize } from '../constants.js';

export interface AuthUserDto {
  id: string;
  familyGroupId: string;
  familyName: string;
  maxFamilyMembers: number;
  patientId: string;
  name: string;
  email: string;
  role: Role;
  phone: string | null;
  textSize: TextSize;
  notificationPrefs: NotificationPrefs;
  isActive: boolean;
  mustChangePassword: boolean;
  passkeyCount: number;
}

export interface FamilyMemberDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  phone: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  deactivatedAt: string | null;
}

export interface PendingInviteDto {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
}

export interface PatientProfileDto {
  id: string;
  familyGroupId: string;
  name: string;
  dob: string | null;
  bloodGroup: string | null;
  allergies: string | null;
  emergencyContact: string | null;
  doctorInfo: string | null;
  timezone: string;
  bpThresholds: BpThresholds;
  graceMinutes: number;
  correctionWindowDays: number;
  defaultReorderDays: number;
  criticalStockDays: number;
  expiryWarningDays: number;
  weeklyCountEnabled: boolean;
  weeklyCountDay: number;
  weeklyCountTime: string;
  monthlyReportEnabled: boolean;
  reportRetentionYears: number | null;
  preferredUnits: PreferredUnits;
  doctorPrepQuestions: string | null;
  needsNewPrescription: boolean;
  maxFamilyMembers: number;
  updatedAt: string;
}

export interface PasskeyDto {
  id: string;
  label: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface AuditLogDto {
  id: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface VitalTypeDto {
  id: string;
  key: string;
  name: string;
  unit: string;
  allowedUnits: string[];
  preferredUnit: string;
  minPlausible: number;
  maxPlausible: number;
  normalMin: number | null;
  normalMax: number | null;
  isBuiltin: boolean;
  isActive: boolean;
}

export interface BpClassificationDto {
  category: 'normal' | 'elevated' | 'stage1' | 'stage2' | 'crisis';
  label: string;
  isCrisis: boolean;
  message: string;
  emergencyNote: string | null;
}

export interface VitalReadingDto {
  id: string;
  vitalTypeId: string;
  vitalKey: string;
  vitalName: string;
  valuePrimary: number;
  valueSecondary: number | null;
  pulse: number | null;
  unit: string;
  displayValuePrimary: number;
  displayUnit: string;
  measuredAt: string;
  context: string | null;
  notes: string | null;
  outOfRangeConfirm: boolean;
  recordedBy: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  bpClassification: BpClassificationDto | null;
}

export interface VitalSummaryItemDto {
  vitalType: VitalTypeDto;
  latest: VitalReadingDto | null;
}

export interface ScheduleEntryDto {
  id: string;
  timeOfDay: string;
  daysOfWeek: number[];
  doseAmount: number;
  isActive: boolean;
}

export interface StockSummaryDto {
  id: string;
  quantity: number;
  unit: string;
  reorderThresholdDays: number;
  expiryDate: string | null;
  pharmacy: string | null;
}

export interface MedicineDto {
  id: string;
  name: string;
  genericName: string | null;
  strength: string;
  form: 'tablet' | 'capsule' | 'syrup' | 'injection' | 'drops' | 'other';
  doseAmount: number;
  doseUnit: string;
  timing: 'before_food' | 'with_food' | 'after_food' | 'any_time';
  instructions: string | null;
  prescriber: string | null;
  pharmacy: string | null;
  startDate: string;
  endDate: string | null;
  status: 'active' | 'paused' | 'stopped';
  notes: string | null;
  hasPhoto: boolean;
  photoUrl: string | null;
  schedules: ScheduleEntryDto[];
  stock: StockSummaryDto | null;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PausePeriodDto {
  id: string;
  medicineId: string | null;
  medicineName: string | null;
  startDate: string;
  endDate: string;
  reason: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  cancelledAt: string | null;
}
