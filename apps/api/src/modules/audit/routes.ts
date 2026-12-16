import { Router } from 'express';
import { paginationSchema, safeJsonParse, type AuditLogDto } from '@fht/shared';
import { asyncHandler } from '../../lib/errors.js';
import { getPrisma } from '../../lib/prisma.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../../middleware/auth.js';

export const auditRouter = Router();

auditRouter.use(requireAuth, requirePasswordChanged, requireRole('patient'));

auditRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize } = paginationSchema.parse(req.query);
    const entity = typeof req.query.entity === 'string' && req.query.entity.trim() ? req.query.entity.trim() : undefined;
    const action = typeof req.query.action === 'string' && req.query.action.trim() ? req.query.action.trim() : undefined;

    const prisma = getPrisma();
    const where = {
      familyGroupId: req.auth!.familyGroupId,
      ...(entity ? { entity } : {}),
      ...(action ? { action: { contains: action } } : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const items: AuditLogDto[] = rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      userName: r.user?.name ?? null,
      userEmail: r.user?.email ?? null,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      details: safeJsonParse<Record<string, unknown>>(r.detailsJson, {}),
      createdAt: r.createdAt.toISOString(),
    }));

    res.json({
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  }),
);
