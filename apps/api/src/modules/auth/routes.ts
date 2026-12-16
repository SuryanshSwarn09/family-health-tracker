import { Router } from 'express';
import {
  DEFAULT_BP_THRESHOLDS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PREFERRED_UNITS,
  acceptInviteSchema,
  changePasswordSchema,
  deletePasskeySchema,
  forgotPasswordSchema,
  loginSchema,
  passkeyLoginOptionsSchema,
  passkeyLoginVerifySchema,
  passkeyRegisterOptionsSchema,
  passkeyRegisterVerifySchema,
  registerFamilySchema,
  resetPasswordSchema,
  updatePasskeyLabelSchema,
} from '@fht/shared';
import { getEnv } from '../../config/env.js';
import { writeAuditLog } from '../../lib/audit.js';
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from '../../lib/crypto.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { sendEmail } from '../../lib/mailer/index.js';
import { buildPasswordResetEmail } from '../../lib/mailer/templates.js';
import { getPrisma } from '../../lib/prisma.js';
import {
  clearAuthCookies,
  createSession,
  ensureCsrfCookie,
  mapAuthUser,
  requireAuth,
  requireCsrf,
  requirePasswordChanged,
} from '../../middleware/auth.js';
import { authRateLimiter, tokenActionRateLimiter } from '../../middleware/rateLimit.js';
import {
  createPasskeyLoginOptions,
  createPasskeyRegistrationOptions,
  deleteUserPasskey,
  listUserPasskeys,
  renameUserPasskey,
  verifyAndSavePasskeyRegistration,
  verifyPasskeyLogin,
} from './passkey.js';
import { ensureBuiltinVitalTypes } from '../vitals/service.js';

export const authRouter = Router();

authRouter.get('/csrf', (req, res) => {
  const csrfToken = ensureCsrfCookie(req, res);
  res.json({ csrfToken });
});

authRouter.post(
  '/login',
  authRateLimiter,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const prisma = getPrisma();

    const user = await prisma.user.findUnique({ where: { email: input.email } });
    // Always run bcrypt check to keep timing uniform
    const dummyHash = '$2a$12$CwTycUXWue0Thq9StjUM0uJ8M8C9X6r0s/gT9qO/p5J4/Z9C6r/6m';
    const passwordMatches = await verifyPassword(input.password, user?.passwordHash ?? dummyHash);

    if (!user || !user.isActive || !passwordMatches) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const { csrfToken } = await createSession(user.id, res);
    const dto = await mapAuthUser(user.id);

    await writeAuditLog(prisma, {
      familyGroupId: user.familyGroupId,
      userId: user.id,
      action: 'login_password',
      entity: 'User',
      entityId: user.id,
    });

    res.json({ user: dto, csrfToken });
  }),
);

authRouter.post(
  '/logout',
  requireAuth,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { sessionId, familyGroupId, user } = req.auth!;
    await prisma.session.deleteMany({ where: { id: sessionId } });
    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'logout',
      entity: 'User',
      entityId: user.id,
    });
    clearAuthCookies(res);
    res.json({ ok: true });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.auth!.user, csrfToken: req.auth!.csrfToken });
  }),
);

authRouter.post(
  '/change-password',
  requireAuth,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = changePasswordSchema.parse(req.body);
    const prisma = getPrisma();
    const { user, sessionId, familyGroupId } = req.auth!;

    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser) throw new AppError(401, 'UNAUTHENTICATED', 'Account not found.');

    const matches = await verifyPassword(input.currentPassword, dbUser.passwordHash);
    if (!matches) {
      throw new AppError(401, 'INVALID_PASSWORD', 'Current password is incorrect.');
    }

    if (input.currentPassword === input.newPassword) {
      throw new AppError(400, 'PASSWORD_REUSED', 'Choose a different password from your current one.');
    }

    const newHash = await hashPassword(input.newPassword);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash, mustChangePassword: false },
      }),
      // Revoke all other sessions
      prisma.session.deleteMany({
        where: { userId: user.id, id: { not: sessionId } },
      }),
    ]);

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'password_changed',
      entity: 'User',
      entityId: user.id,
    });

    const updated = await mapAuthUser(user.id);
    res.json({ user: updated });
  }),
);

authRouter.post(
  '/forgot-password',
  tokenActionRateLimiter,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = forgotPasswordSchema.parse(req.body);
    const prisma = getPrisma();
    const env = getEnv();

    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (user && user.isActive) {
      const rawToken = generateOpaqueToken(32);
      const expiresMinutes = 60;
      await prisma.authToken.create({
        data: {
          familyGroupId: user.familyGroupId,
          userId: user.id,
          email: user.email,
          type: 'password_reset',
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + expiresMinutes * 60 * 1000),
          createdBy: user.id,
        },
      });
      const resetUrl = `${env.APP_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
      const emailPayload = buildPasswordResetEmail({ name: user.name, resetUrl, expiresMinutes });
      await sendEmail({ to: user.email, kind: 'password_reset', ...emailPayload });
      await writeAuditLog(prisma, {
        familyGroupId: user.familyGroupId,
        userId: user.id,
        action: 'password_reset_requested',
        entity: 'User',
        entityId: user.id,
      });
    }

    // Generic response prevents email enumeration
    res.json({
      ok: true,
      message: 'If an active account matches that email, a password reset link has been sent.',
    });
  }),
);

authRouter.post(
  '/reset-password',
  tokenActionRateLimiter,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = resetPasswordSchema.parse(req.body);
    const prisma = getPrisma();
    const tokenHash = hashToken(input.token);

    const record = await prisma.authToken.findUnique({ where: { tokenHash } });
    if (
      !record ||
      record.type !== 'password_reset' ||
      record.usedAt !== null ||
      record.expiresAt.getTime() <= Date.now() ||
      !record.userId
    ) {
      throw new AppError(400, 'INVALID_TOKEN', 'This password reset link is invalid or expired.');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await prisma.$transaction(async (tx) => {
      const updated = await tx.authToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (updated.count !== 1) {
        throw new AppError(400, 'INVALID_TOKEN', 'This password reset link has already been used.');
      }
      await tx.user.update({
        where: { id: record.userId! },
        data: { passwordHash, mustChangePassword: false },
      });
      await tx.session.deleteMany({ where: { userId: record.userId! } });
      await writeAuditLog(tx, {
        familyGroupId: record.familyGroupId,
        userId: record.userId!,
        action: 'password_reset_completed',
        entity: 'User',
        entityId: record.userId!,
      });
    });

    res.json({ ok: true });
  }),
);

authRouter.post(
  '/accept-invite',
  tokenActionRateLimiter,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = acceptInviteSchema.parse(req.body);
    const prisma = getPrisma();
    const tokenHash = hashToken(input.token);

    const invite = await prisma.authToken.findUnique({
      where: { tokenHash },
      include: { familyGroup: true },
    });

    if (
      !invite ||
      invite.type !== 'invite' ||
      invite.usedAt !== null ||
      invite.expiresAt.getTime() <= Date.now() ||
      !invite.role
    ) {
      throw new AppError(400, 'INVALID_INVITE', 'This invitation link is invalid or has expired.');
    }

    const existingEmail = await prisma.user.findUnique({ where: { email: invite.email } });
    if (existingEmail) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const createdUser = await prisma.$transaction(async (tx) => {
      const activeCount = await tx.user.count({
        where: { familyGroupId: invite.familyGroupId, isActive: true },
      });
      if (activeCount >= invite.familyGroup.maxMembers) {
        throw new AppError(400, 'FAMILY_FULL', 'This family group has reached its member limit.');
      }

      const claimed = await tx.authToken.updateMany({
        where: { id: invite.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new AppError(400, 'INVALID_INVITE', 'This invitation has already been used.');
      }

      const newUser = await tx.user.create({
        data: {
          familyGroupId: invite.familyGroupId,
          name: input.name,
          email: invite.email,
          passwordHash,
          role: invite.role!,
          phone: input.phone || null,
          notificationPrefsJson: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
          isActive: true,
          mustChangePassword: false,
        },
      });

      await writeAuditLog(tx, {
        familyGroupId: invite.familyGroupId,
        userId: newUser.id,
        action: 'invite_accepted',
        entity: 'User',
        entityId: newUser.id,
        details: { role: newUser.role, email: newUser.email },
      });

      return newUser;
    });

    const { csrfToken } = await createSession(createdUser.id, res);
    const dto = await mapAuthUser(createdUser.id);
    res.status(201).json({ user: dto, csrfToken });
  }),
);

authRouter.post(
  '/register-family',
  tokenActionRateLimiter,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const env = getEnv();
    if (!env.ALLOW_PUBLIC_SIGNUP) {
      throw new AppError(403, 'SIGNUP_DISABLED', 'Public registration is disabled on this server.');
    }

    const input = registerFamilySchema.parse(req.body);
    const prisma = getPrisma();

    const exists = await prisma.user.findUnique({ where: { email: input.email } });
    if (exists) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const createdUser = await prisma.$transaction(async (tx) => {
      const group = await tx.familyGroup.create({
        data: { name: input.familyName, maxMembers: env.MAX_FAMILY_MEMBERS },
      });
      const patientProfile = await tx.patientProfile.create({
        data: {
          familyGroupId: group.id,
          name: input.patientName,
          timezone: input.timezone ?? env.DEFAULT_TIMEZONE,
          bpThresholdsJson: JSON.stringify(DEFAULT_BP_THRESHOLDS),
          graceMinutes: env.DEFAULT_GRACE_MINUTES,
          correctionWindowDays: env.DEFAULT_CORRECTION_WINDOW_DAYS,
          defaultReorderDays: env.DEFAULT_REORDER_DAYS,
          criticalStockDays: env.DEFAULT_CRITICAL_STOCK_DAYS,
          expiryWarningDays: env.DEFAULT_EXPIRY_WARNING_DAYS,
          preferredUnitsJson: JSON.stringify(DEFAULT_PREFERRED_UNITS),
        },
      });
      await ensureBuiltinVitalTypes(tx, group.id, patientProfile.id);
      const user = await tx.user.create({
        data: {
          familyGroupId: group.id,
          name: input.patientName,
          email: input.email,
          passwordHash,
          role: 'patient',
          notificationPrefsJson: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
          isActive: true,
          mustChangePassword: false,
        },
      });
      await writeAuditLog(tx, {
        familyGroupId: group.id,
        userId: user.id,
        action: 'family_registered',
        entity: 'FamilyGroup',
        entityId: group.id,
      });
      return user;
    });

    const { csrfToken } = await createSession(createdUser.id, res);
    const dto = await mapAuthUser(createdUser.id);
    res.status(201).json({ user: dto, csrfToken });
  }),
);

// === WebAuthn / Passkeys (Biometric Fingerprint / Face ID / Windows Hello) ===

authRouter.post(
  '/passkeys/login/options',
  authRateLimiter,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = passkeyLoginOptionsSchema.parse(req.body ?? {});
    const result = await createPasskeyLoginOptions(input.email || undefined);
    res.json(result);
  }),
);

authRouter.post(
  '/passkeys/login/verify',
  authRateLimiter,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = passkeyLoginVerifySchema.parse(req.body);
    const verified = await verifyPasskeyLogin({
      challengeId: input.challengeId,
      response: input.response,
    });
    const { csrfToken } = await createSession(verified.userId, res);
    const dto = await mapAuthUser(verified.userId);
    res.json({ user: dto, csrfToken });
  }),
);

authRouter.get(
  '/passkeys',
  requireAuth,
  requirePasswordChanged,
  asyncHandler(async (req, res) => {
    const passkeys = await listUserPasskeys(req.auth!.user.id);
    res.json({ passkeys });
  }),
);

authRouter.post(
  '/passkeys/register/options',
  requireAuth,
  requirePasswordChanged,
  requireCsrf,
  asyncHandler(async (req, res) => {
    passkeyRegisterOptionsSchema.parse(req.body ?? {});
    const options = await createPasskeyRegistrationOptions(req.auth!.user);
    res.json({ options });
  }),
);

authRouter.post(
  '/passkeys/register/verify',
  requireAuth,
  requirePasswordChanged,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = passkeyRegisterVerifySchema.parse(req.body);
    const passkey = await verifyAndSavePasskeyRegistration({
      userId: req.auth!.user.id,
      familyGroupId: req.auth!.familyGroupId,
      mustChangePassword: req.auth!.user.mustChangePassword,
      label: input.label,
      response: input.response,
    });
    res.status(201).json({ passkey });
  }),
);

authRouter.patch(
  '/passkeys/:id',
  requireAuth,
  requirePasswordChanged,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = updatePasskeyLabelSchema.parse(req.body);
    const passkey = await renameUserPasskey({
      id: req.params.id!,
      userId: req.auth!.user.id,
      familyGroupId: req.auth!.familyGroupId,
      label: input.label,
    });
    res.json({ passkey });
  }),
);

authRouter.delete(
  '/passkeys/:id',
  requireAuth,
  requirePasswordChanged,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = deletePasskeySchema.parse(req.body);
    await deleteUserPasskey({
      id: req.params.id!,
      userId: req.auth!.user.id,
      familyGroupId: req.auth!.familyGroupId,
      currentPassword: input.currentPassword,
    });
    res.json({ ok: true });
  }),
);
