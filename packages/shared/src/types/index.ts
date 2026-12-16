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
