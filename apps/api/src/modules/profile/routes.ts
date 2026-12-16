import { Router } from 'express';
import {
  DEFAULT_BP_THRESHOLDS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PREFERRED_UNITS,
  safeJsonParse,
  updateMySettingsSchema,
  updateProfileSchema,
  type BpThresholds,
  type NotificationPrefs,
  type PatientProfileDto,
  type PreferredUnits,
} from '@fht/shared';
import { IANAZone } from 'luxon';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { getPrisma } from '../../lib/prisma.js';
import { mapAuthUser, requireAuth, requireCsrf, requirePasswordChanged, requireRole } from '../../middleware/auth.js';

export const profileRouter = Router();

function toProfileDto(
  profile: {
    id: string;
    familyGroupId: string;
    name: string;
    dob: string | null;
    bloodGroup: string | null;
    allergies: string | null;
    emergencyContact: string | null;
    doctorInfo: string | null;
    timezone: string;
    bpThresholdsJson: string;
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
    preferredUnitsJson: string;
    doctorPrepQuestions: string | null;
    needsNewPrescription: boolean;
    updatedAt: Date;
  },
  maxFamilyMembers: number,
): PatientProfileDto {
  return {
    id: profile.id,
    familyGroupId: profile.familyGroupId,
    name: profile.name,
    dob: profile.dob,
    bloodGroup: profile.bloodGroup,
    allergies: profile.allergies,
    emergencyContact: profile.emergencyContact,
    doctorInfo: profile.doctorInfo,
    timezone: profile.timezone,
    bpThresholds: safeJsonParse<BpThresholds>(profile.bpThresholdsJson, DEFAULT_BP_THRESHOLDS),
    graceMinutes: profile.graceMinutes,
    correctionWindowDays: profile.correctionWindowDays,
    defaultReorderDays: profile.defaultReorderDays,
    criticalStockDays: profile.criticalStockDays,
    expiryWarningDays: profile.expiryWarningDays,
    weeklyCountEnabled: profile.weeklyCountEnabled,
    weeklyCountDay: profile.weeklyCountDay,
    weeklyCountTime: profile.weeklyCountTime,
    monthlyReportEnabled: profile.monthlyReportEnabled,
    reportRetentionYears: profile.reportRetentionYears,
    preferredUnits: safeJsonParse<PreferredUnits>(profile.preferredUnitsJson, DEFAULT_PREFERRED_UNITS),
    doctorPrepQuestions: profile.doctorPrepQuestions,
    needsNewPrescription: profile.needsNewPrescription,
    maxFamilyMembers,
    updatedAt: profile.updatedAt.toISOString(),
  };
}

profileRouter.get(
  '/profile',
  requireAuth,
  requirePasswordChanged,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    const [profile, group] = await Promise.all([
      prisma.patientProfile.findFirst({ where: { id: patientId, familyGroupId } }),
      prisma.familyGroup.findUnique({ where: { id: familyGroupId } }),
    ]);
    if (!profile || !group) throw new AppError(404, 'NOT_FOUND', 'Patient profile not found.');
    res.json({ profile: toProfileDto(profile, group.maxMembers) });
  }),
);

profileRouter.patch(
  '/profile',
  requireAuth,
  requirePasswordChanged,
  requireRole('patient'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = updateProfileSchema.parse(req.body);
    if (input.timezone && !IANAZone.isValidZone(input.timezone)) {
      throw new AppError(400, 'INVALID_TIMEZONE', 'Enter a valid IANA timezone (for example, Asia/Kolkata).');
    }

    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const result = await prisma.$transaction(async (tx) => {
      if (input.maxFamilyMembers !== undefined) {
        const activeCount = await tx.user.count({ where: { familyGroupId, isActive: true } });
        if (input.maxFamilyMembers < activeCount) {
          throw new AppError(
            400,
            'INVALID_FAMILY_LIMIT',
            `Cannot lower member limit below the ${activeCount} active accounts.`,
          );
        }
        await tx.familyGroup.update({
          where: { id: familyGroupId },
          data: { maxMembers: input.maxFamilyMembers },
        });
      }

      const profile = await tx.patientProfile.update({
        where: { id: patientId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.dob !== undefined ? { dob: input.dob } : {}),
          ...(input.bloodGroup !== undefined ? { bloodGroup: input.bloodGroup } : {}),
          ...(input.allergies !== undefined ? { allergies: input.allergies } : {}),
          ...(input.emergencyContact !== undefined ? { emergencyContact: input.emergencyContact } : {}),
          ...(input.doctorInfo !== undefined ? { doctorInfo: input.doctorInfo } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.bpThresholds !== undefined ? { bpThresholdsJson: JSON.stringify(input.bpThresholds) } : {}),
          ...(input.graceMinutes !== undefined ? { graceMinutes: input.graceMinutes } : {}),
          ...(input.correctionWindowDays !== undefined ? { correctionWindowDays: input.correctionWindowDays } : {}),
          ...(input.defaultReorderDays !== undefined ? { defaultReorderDays: input.defaultReorderDays } : {}),
          ...(input.criticalStockDays !== undefined ? { criticalStockDays: input.criticalStockDays } : {}),
          ...(input.expiryWarningDays !== undefined ? { expiryWarningDays: input.expiryWarningDays } : {}),
          ...(input.weeklyCountEnabled !== undefined ? { weeklyCountEnabled: input.weeklyCountEnabled } : {}),
          ...(input.weeklyCountDay !== undefined ? { weeklyCountDay: input.weeklyCountDay } : {}),
          ...(input.weeklyCountTime !== undefined ? { weeklyCountTime: input.weeklyCountTime } : {}),
          ...(input.monthlyReportEnabled !== undefined ? { monthlyReportEnabled: input.monthlyReportEnabled } : {}),
          ...(input.reportRetentionYears !== undefined ? { reportRetentionYears: input.reportRetentionYears } : {}),
          ...(input.preferredUnits !== undefined ? { preferredUnitsJson: JSON.stringify(input.preferredUnits) } : {}),
        },
      });

      const group = await tx.familyGroup.findUnique({ where: { id: familyGroupId } });

      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'profile_updated',
        entity: 'PatientProfile',
        entityId: patientId,
        details: { updatedFields: Object.keys(input) },
      });

      return { profile, maxMembers: group?.maxMembers ?? 4 };
    });

    res.json({ profile: toProfileDto(result.profile, result.maxMembers) });
  }),
);

profileRouter.patch(
  '/me/settings',
  requireAuth,
  requirePasswordChanged,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = updateMySettingsSchema.parse(req.body);
    const prisma = getPrisma();
    const { user, familyGroupId } = req.auth!;

    const existing = await prisma.user.findUnique({ where: { id: user.id } });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'User not found.');

    const mergedPrefs: NotificationPrefs = input.notificationPrefs
      ? input.notificationPrefs
      : safeJsonParse<NotificationPrefs>(existing.notificationPrefsJson, DEFAULT_NOTIFICATION_PREFS);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.textSize !== undefined ? { textSize: input.textSize } : {}),
        ...(input.notificationPrefs !== undefined ? { notificationPrefsJson: JSON.stringify(mergedPrefs) } : {}),
      },
    });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'user_settings_updated',
      entity: 'User',
      entityId: user.id,
      details: { updatedFields: Object.keys(input) },
    });

    const dto = await mapAuthUser(user.id);
    res.json({ user: dto });
  }),
);
