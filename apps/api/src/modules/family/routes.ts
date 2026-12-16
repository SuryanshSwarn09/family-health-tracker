import { Router } from 'express';
import {
  inviteMemberSchema,
  updateMemberSchema,
  type FamilyMemberDto,
  type PendingInviteDto,
  type Role,
} from '@fht/shared';
import { getEnv } from '../../config/env.js';
import { writeAuditLog } from '../../lib/audit.js';
import { generateOpaqueToken, hashToken } from '../../lib/crypto.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { sendEmail } from '../../lib/mailer/index.js';
import { buildInviteEmail } from '../../lib/mailer/templates.js';
import { getPrisma } from '../../lib/prisma.js';
import { requireAuth, requireCsrf, requirePasswordChanged, requireRole } from '../../middleware/auth.js';

export const familyRouter = Router();

familyRouter.use(requireAuth, requirePasswordChanged, requireRole('patient'));

familyRouter.get(
  '/members',
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId } = req.auth!;

    const [group, users, invites] = await Promise.all([
      prisma.familyGroup.findUnique({ where: { id: familyGroupId } }),
      prisma.user.findMany({
        where: { familyGroupId },
        orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.authToken.findMany({
        where: {
          familyGroupId,
          type: 'invite',
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const members: FamilyMemberDto[] = users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role as Role,
      phone: u.phone,
      isActive: u.isActive,
      mustChangePassword: u.mustChangePassword,
      createdAt: u.createdAt.toISOString(),
      deactivatedAt: u.deactivatedAt?.toISOString() ?? null,
    }));

    const pendingInvites: PendingInviteDto[] = invites.map((i) => ({
      id: i.id,
      email: i.email,
      role: (i.role ?? 'viewer') as Role,
      expiresAt: i.expiresAt.toISOString(),
      createdAt: i.createdAt.toISOString(),
    }));

    res.json({
      familyName: group?.name ?? 'Family',
      maxMembers: group?.maxMembers ?? 4,
      members,
      pendingInvites,
    });
  }),
);

familyRouter.post(
  '/invites',
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = inviteMemberSchema.parse(req.body);
    const prisma = getPrisma();
    const env = getEnv();
    const { familyGroupId, user } = req.auth!;

    const existingUser = await prisma.user.findUnique({ where: { email: input.email } });
    if (existingUser) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const group = await prisma.familyGroup.findUnique({ where: { id: familyGroupId } });
    if (!group) throw new AppError(404, 'NOT_FOUND', 'Family group not found.');

    const [activeMembers, pendingInvites] = await Promise.all([
      prisma.user.count({ where: { familyGroupId, isActive: true } }),
      prisma.authToken.count({
        where: {
          familyGroupId,
          type: 'invite',
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
    ]);

    if (activeMembers + pendingInvites >= group.maxMembers) {
      throw new AppError(
        400,
        'FAMILY_LIMIT_REACHED',
        `Family group limit reached (${group.maxMembers} accounts including pending invites).`,
      );
    }

    // Supersede any expired/old unused invite for the same email in this family
    await prisma.authToken.updateMany({
      where: { familyGroupId, email: input.email, type: 'invite', usedAt: null },
      data: { usedAt: new Date() },
    });

    const rawToken = generateOpaqueToken(32);
    const expiresHours = 72;
    const invite = await prisma.authToken.create({
      data: {
        familyGroupId,
        email: input.email,
        inviteName: input.name,
        type: 'invite',
        role: input.role,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + expiresHours * 60 * 60 * 1000),
        createdBy: user.id,
      },
    });

    const inviteUrl = `${env.APP_URL}/accept-invite?token=${encodeURIComponent(rawToken)}`;
    const emailPayload = buildInviteEmail({
      inviteeName: input.name,
      familyName: group.name,
      role: input.role,
      inviteUrl,
      expiresHours,
    });
    const emailResult = await sendEmail({ to: input.email, kind: 'invite', ...emailPayload });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'member_invited',
      entity: 'AuthToken',
      entityId: invite.id,
      details: { email: input.email, role: input.role, emailStatus: emailResult.status },
    });

    res.status(201).json({
      invite: {
        id: invite.id,
        email: invite.email,
        role: invite.role as Role,
        expiresAt: invite.expiresAt.toISOString(),
        createdAt: invite.createdAt.toISOString(),
      },
      emailStatus: emailResult.status,
    });
  }),
);

familyRouter.delete(
  '/invites/:id',
  requireCsrf,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, user } = req.auth!;
    const invite = await prisma.authToken.findFirst({
      where: { id: req.params.id!, familyGroupId, type: 'invite', usedAt: null },
    });
    if (!invite) throw new AppError(404, 'NOT_FOUND', 'Pending invite not found.');

    await prisma.authToken.update({ where: { id: invite.id }, data: { usedAt: new Date() } });
    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'invite_revoked',
      entity: 'AuthToken',
      entityId: invite.id,
      details: { email: invite.email },
    });
    res.json({ ok: true });
  }),
);

familyRouter.patch(
  '/members/:id',
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = updateMemberSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, user } = req.auth!;
    const targetId = req.params.id!;

    const target = await prisma.user.findFirst({ where: { id: targetId, familyGroupId } });
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Family member not found.');

    if (target.role === 'patient') {
      throw new AppError(400, 'CANNOT_MODIFY_PATIENT', 'The Patient (Admin) role cannot be changed or deactivated.');
    }

    if (input.isActive === true && !target.isActive) {
      const group = await prisma.familyGroup.findUnique({ where: { id: familyGroupId } });
      const activeCount = await prisma.user.count({ where: { familyGroupId, isActive: true } });
      if (group && activeCount >= group.maxMembers) {
        throw new AppError(400, 'FAMILY_LIMIT_REACHED', `Cannot reactivate: family limit (${group.maxMembers}) reached.`);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: target.id },
        data: {
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isActive !== undefined
            ? {
                isActive: input.isActive,
                deactivatedAt: input.isActive ? null : new Date(),
              }
            : {}),
        },
      });
      if (input.isActive === false) {
        await tx.session.deleteMany({ where: { userId: target.id } });
      }
      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'member_updated',
        entity: 'User',
        entityId: target.id,
        details: {
          role: input.role,
          isActive: input.isActive,
        },
      });
      return row;
    });

    res.json({
      member: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role as Role,
        phone: updated.phone,
        isActive: updated.isActive,
        mustChangePassword: updated.mustChangePassword,
        createdAt: updated.createdAt.toISOString(),
        deactivatedAt: updated.deactivatedAt?.toISOString() ?? null,
      },
    });
  }),
);

familyRouter.delete(
  '/members/:id',
  requireCsrf,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, user } = req.auth!;
    const target = await prisma.user.findFirst({ where: { id: req.params.id!, familyGroupId } });
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Family member not found.');
    if (target.role === 'patient') {
      throw new AppError(400, 'CANNOT_DELETE_PATIENT', 'Cannot remove the Patient account from this page.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { userId: target.id } });
      await tx.passkeyCredential.deleteMany({ where: { userId: target.id } });
      await tx.authToken.deleteMany({ where: { userId: target.id } });
      await tx.user.delete({ where: { id: target.id } });
      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'member_removed',
        entity: 'User',
        entityId: target.id,
        details: { email: target.email, role: target.role },
      });
    });

    res.json({ ok: true });
  }),
);
