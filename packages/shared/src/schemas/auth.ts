import { z } from 'zod';
import {
  ALERT_TYPES,
  PASSWORD_MIN_LENGTH,
  ROLES,
  TEXT_SIZES,
  type AlertType,
} from '../constants.js';

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);

export const passwordPolicySchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(128, 'Password is too long')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[0-9]/, 'Password must include a number');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(128),
  newPassword: passwordPolicySchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, 'Invalid reset token').max(256),
  newPassword: passwordPolicySchema,
});

export const acceptInviteSchema = z.object({
  token: z.string().min(16, 'Invalid invitation token').max(256),
  name: z.string().trim().min(1, 'Name is required').max(120),
  password: passwordPolicySchema,
  phone: z.string().trim().max(32).optional().or(z.literal('')),
});

export const registerFamilySchema = z.object({
  familyName: z.string().trim().min(1, 'Family name is required').max(120),
  patientName: z.string().trim().min(1, 'Your name is required').max(120),
  email: emailSchema,
  password: passwordPolicySchema,
  timezone: z.string().trim().min(1).max(64).optional(),
});

export const inviteMemberSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(1, 'Name is required').max(120),
  role: z.enum(['caregiver', 'viewer']),
});

export const updateMemberSchema = z.object({
  role: z.enum(['caregiver', 'viewer']).optional(),
  isActive: z.boolean().optional(),
  name: z.string().trim().min(1).max(120).optional(),
});

export const passkeyLoginOptionsSchema = z.object({
  email: emailSchema.optional().or(z.literal('')),
});

export const passkeyRegisterOptionsSchema = z.object({
  label: z.string().trim().min(1, 'Device name is required').max(80).optional(),
});

export const passkeyRegisterVerifySchema = z.object({
  label: z.string().trim().min(1).max(80).default('Passkey'),
  response: z.record(z.string(), z.unknown()),
});

export const passkeyLoginVerifySchema = z.object({
  challengeId: z.string().uuid().optional(),
  response: z.record(z.string(), z.unknown()),
});

export const updatePasskeyLabelSchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(80),
});

export const deletePasskeySchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required to remove a passkey').max(128),
});

export const bpThresholdsSchema = z
  .object({
    elevatedSysMin: z.number().int().min(90).max(180),
    elevatedSysMax: z.number().int().min(100).max(190),
    stage1SysMin: z.number().int().min(110).max(200),
    stage1DiaMin: z.number().int().min(60).max(120),
    stage2SysMin: z.number().int().min(120).max(220),
    stage2DiaMin: z.number().int().min(70).max(130),
    crisisSysAbove: z.number().int().min(150).max(260),
    crisisDiaAbove: z.number().int().min(90).max(160),
  })
  .refine((v) => v.elevatedSysMin < v.stage1SysMin && v.stage1SysMin < v.stage2SysMin && v.stage2SysMin < v.crisisSysAbove, {
    message: 'Systolic BP thresholds must be strictly increasing',
  })
  .refine((v) => v.stage1DiaMin < v.stage2DiaMin && v.stage2DiaMin < v.crisisDiaAbove, {
    message: 'Diastolic BP thresholds must be strictly increasing',
  });

export const preferredUnitsSchema = z.object({
  bloodSugar: z.enum(['mg/dL', 'mmol/L']),
  weight: z.enum(['kg', 'lb']),
  temperature: z.enum(['C', 'F']),
});

const alertTypeBooleanRecord = z.object(
  Object.fromEntries(ALERT_TYPES.map((t) => [t, z.boolean()])) as Record<AlertType, z.ZodBoolean>,
);

export const notificationPrefsSchema = z.object({
  channels: z.object({
    in_app: z.boolean(),
    email: z.boolean(),
    sms: z.boolean(),
    whatsapp: z.boolean(),
  }),
  types: alertTypeBooleanRecord,
});

export const updateMySettingsSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(32).optional().nullable(),
  textSize: z.enum(TEXT_SIZES).optional(),
  notificationPrefs: notificationPrefsSchema.optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').nullable().optional(),
  bloodGroup: z.string().trim().max(16).nullable().optional(),
  allergies: z.string().trim().max(1000).nullable().optional(),
  emergencyContact: z.string().trim().max(500).nullable().optional(),
  doctorInfo: z.string().trim().max(1000).nullable().optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  bpThresholds: bpThresholdsSchema.optional(),
  graceMinutes: z.number().int().min(0).max(360).optional(),
  correctionWindowDays: z.number().int().min(1).max(60).optional(),
  defaultReorderDays: z.number().int().min(1).max(90).optional(),
  criticalStockDays: z.number().int().min(0).max(30).optional(),
  expiryWarningDays: z.number().int().min(1).max(180).optional(),
  weeklyCountEnabled: z.boolean().optional(),
  weeklyCountDay: z.number().int().min(0).max(6).optional(),
  weeklyCountTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm').optional(),
  monthlyReportEnabled: z.boolean().optional(),
  reportRetentionYears: z.number().int().min(1).max(50).nullable().optional(),
  preferredUnits: preferredUnitsSchema.optional(),
  maxFamilyMembers: z.number().int().min(1).max(20).optional(),
});

export const roleSchema = z.enum(ROLES);
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
