import { Router } from 'express';
import {
  BP_CRISIS_EMERGENCY_NOTE,
  BP_CRISIS_MESSAGE,
  classifyBloodPressure,
  createVitalReadingSchema,
  createVitalTypeSchema,
  updateVitalReadingSchema,
  updateVitalTypeSchema,
  vitalsQuerySchema,
} from '@fht/shared';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { getPrisma } from '../../lib/prisma.js';
import { requireAuth, requireCsrf, requirePasswordChanged, requireRole } from '../../middleware/auth.js';
import {
  checkPlausibleRange,
  csvCell,
  ensureBuiltinVitalTypes,
  mapVitalReadingDto,
  mapVitalTypeDto,
  parsePatientVitalsConfig,
  resolveValidUnit,
  slugifyVitalKey,
} from './service.js';

export const vitalsRouter = Router();

vitalsRouter.use(requireAuth, requirePasswordChanged);

async function loadPatientAndUserNames(familyGroupId: string, patientId: string) {
  const prisma = getPrisma();
  const [profile, users] = await Promise.all([
    prisma.patientProfile.findFirst({ where: { id: patientId, familyGroupId } }),
    prisma.user.findMany({ where: { familyGroupId }, select: { id: true, name: true } }),
  ]);
  if (!profile) throw new AppError(404, 'NOT_FOUND', 'Patient profile not found.');
  const { bpThresholds, preferredUnits } = parsePatientVitalsConfig(profile);
  const userNameMap = new Map(users.map((u) => [u.id, u.name]));
  return { profile, bpThresholds, preferredUnits, userNameMap };
}

vitalsRouter.get(
  '/types',
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    await ensureBuiltinVitalTypes(prisma, familyGroupId, patientId);

    const includeInactive = req.query.includeInactive === 'true' && req.auth!.user.role === 'patient';
    const [{ preferredUnits }, rows] = await Promise.all([
      loadPatientAndUserNames(familyGroupId, patientId),
      prisma.vitalType.findMany({
        where: { familyGroupId, patientId, ...(includeInactive ? {} : { isActive: true }) },
        orderBy: [{ isBuiltin: 'desc' }, { name: 'asc' }],
      }),
    ]);

    res.json({ types: rows.map((r) => mapVitalTypeDto(r, preferredUnits)) });
  }),
);

vitalsRouter.post(
  '/types',
  requireRole('patient'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = createVitalTypeSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const baseKey = slugifyVitalKey(input.name);
    let key = baseKey;
    let suffix = 2;
    while (await prisma.vitalType.findUnique({ where: { patientId_key: { patientId, key } } })) {
      key = `${baseKey}_${suffix}`;
      suffix++;
    }

    const created = await prisma.vitalType.create({
      data: {
        familyGroupId,
        patientId,
        key,
        name: input.name,
        unit: input.unit,
        minPlausible: input.minPlausible,
        maxPlausible: input.maxPlausible,
        normalMin: input.normalMin ?? null,
        normalMax: input.normalMax ?? null,
        isBuiltin: false,
        isActive: true,
      },
    });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'vital_type_created',
      entity: 'VitalType',
      entityId: created.id,
      details: { name: created.name, unit: created.unit },
    });

    const { preferredUnits } = await loadPatientAndUserNames(familyGroupId, patientId);
    res.status(201).json({ type: mapVitalTypeDto(created, preferredUnits) });
  }),
);

vitalsRouter.patch(
  '/types/:id',
  requireRole('patient'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = updateVitalTypeSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const existing = await prisma.vitalType.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Vital type not found.');

    const nextMin = input.minPlausible ?? existing.minPlausible;
    const nextMax = input.maxPlausible ?? existing.maxPlausible;
    if (nextMin >= nextMax) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Minimum plausible value must be less than maximum.');
    }

    const updated = await prisma.vitalType.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.unit !== undefined && !existing.isBuiltin ? { unit: input.unit } : {}),
        ...(input.minPlausible !== undefined ? { minPlausible: input.minPlausible } : {}),
        ...(input.maxPlausible !== undefined ? { maxPlausible: input.maxPlausible } : {}),
        ...(input.normalMin !== undefined ? { normalMin: input.normalMin } : {}),
        ...(input.normalMax !== undefined ? { normalMax: input.normalMax } : {}),
        ...(input.isActive !== undefined && !existing.isBuiltin ? { isActive: input.isActive } : {}),
      },
    });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'vital_type_updated',
      entity: 'VitalType',
      entityId: updated.id,
      details: { updatedFields: Object.keys(input) },
    });

    const { preferredUnits } = await loadPatientAndUserNames(familyGroupId, patientId);
    res.json({ type: mapVitalTypeDto(updated, preferredUnits) });
  }),
);

vitalsRouter.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    await ensureBuiltinVitalTypes(prisma, familyGroupId, patientId);

    const [{ bpThresholds, preferredUnits, userNameMap }, types] = await Promise.all([
      loadPatientAndUserNames(familyGroupId, patientId),
      prisma.vitalType.findMany({
        where: { familyGroupId, patientId, isActive: true },
        orderBy: [{ isBuiltin: 'desc' }, { name: 'asc' }],
      }),
    ]);

    const items = await Promise.all(
      types.map(async (vt) => {
        const latestRow = await prisma.vitalReading.findFirst({
          where: { familyGroupId, patientId, vitalTypeId: vt.id, deletedAt: null },
          include: { vitalType: { select: { key: true, name: true, unit: true } } },
          orderBy: { measuredAt: 'desc' },
        });
        return {
          vitalType: mapVitalTypeDto(vt, preferredUnits),
          latest: latestRow ? mapVitalReadingDto(latestRow, userNameMap, bpThresholds, preferredUnits) : null,
        };
      }),
    );

    res.json({ items });
  }),
);

vitalsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = vitalsQuerySchema.parse(req.query);
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    await ensureBuiltinVitalTypes(prisma, familyGroupId, patientId);

    const where = {
      familyGroupId,
      patientId,
      deletedAt: null,
      ...(query.vitalTypeId ? { vitalTypeId: query.vitalTypeId } : {}),
      ...(query.vitalKey ? { vitalType: { key: query.vitalKey } } : {}),
      ...(query.from || query.to
        ? {
            measuredAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [{ bpThresholds, preferredUnits, userNameMap }, total, rows] = await Promise.all([
      loadPatientAndUserNames(familyGroupId, patientId),
      prisma.vitalReading.count({ where }),
      prisma.vitalReading.findMany({
        where,
        include: { vitalType: { select: { key: true, name: true, unit: true } } },
        orderBy: { [query.sortBy]: query.sortDir },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    res.json({
      items: rows.map((r) => mapVitalReadingDto(r, userNameMap, bpThresholds, preferredUnits)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    });
  }),
);

vitalsRouter.get(
  '/export.csv',
  asyncHandler(async (req, res) => {
    const query = vitalsQuerySchema.parse({ ...req.query, page: 1, pageSize: 100 });
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const where = {
      familyGroupId,
      patientId,
      deletedAt: null,
      ...(query.vitalTypeId ? { vitalTypeId: query.vitalTypeId } : {}),
      ...(query.vitalKey ? { vitalType: { key: query.vitalKey } } : {}),
      ...(query.from || query.to
        ? {
            measuredAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [{ bpThresholds, preferredUnits, userNameMap }, rows] = await Promise.all([
      loadPatientAndUserNames(familyGroupId, patientId),
      prisma.vitalReading.findMany({
        where,
        include: { vitalType: { select: { key: true, name: true, unit: true } } },
        orderBy: { measuredAt: 'desc' },
        take: 10000,
      }),
    ]);

    const header = [
      'Measured At (UTC)',
      'Vital Type',
      'Value',
      'Secondary (Diastolic)',
      'Pulse (bpm)',
      'Entered Unit',
      'Display Value',
      'Display Unit',
      'BP Category',
      'Context',
      'Out Of Range Confirmed',
      'Recorded By',
      'Notes',
    ].join(',');

    const lines = rows.map((row) => {
      const dto = mapVitalReadingDto(row, userNameMap, bpThresholds, preferredUnits);
      return [
        csvCell(dto.measuredAt),
        csvCell(dto.vitalName),
        csvCell(dto.valuePrimary),
        csvCell(dto.valueSecondary),
        csvCell(dto.pulse),
        csvCell(dto.unit),
        csvCell(dto.displayValuePrimary),
        csvCell(dto.displayUnit),
        csvCell(dto.bpClassification?.label ?? ''),
        csvCell(dto.context ?? ''),
        csvCell(dto.outOfRangeConfirm ? 'Yes' : 'No'),
        csvCell(dto.recordedByName),
        csvCell(dto.notes ?? ''),
      ].join(',');
    });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'vitals_exported_csv',
      entity: 'VitalReading',
      details: { rowCount: rows.length },
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="vitals-history.csv"');
    res.send([header, ...lines].join('\r\n'));
  }),
);

vitalsRouter.post(
  '/',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = createVitalReadingSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const vitalType = await prisma.vitalType.findFirst({
      where: { id: input.vitalTypeId, familyGroupId, patientId, isActive: true },
    });
    if (!vitalType) throw new AppError(404, 'NOT_FOUND', 'Vital type not found.');

    const resolvedUnit = resolveValidUnit(vitalType.key, vitalType.unit, input.unit);
    if (!resolvedUnit) {
      throw new AppError(400, 'INVALID_UNIT', `Unit is not valid for ${vitalType.name}.`);
    }

    if (vitalType.key === 'blood_pressure' && (input.valueSecondary === null || input.valueSecondary === undefined)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Diastolic blood pressure is required for a BP reading.');
    }

    const warnings = checkPlausibleRange({
      vitalType,
      valuePrimary: input.valuePrimary,
      valueSecondary: input.valueSecondary ?? null,
      pulse: input.pulse ?? null,
      unit: resolvedUnit,
    });

    if (warnings.length > 0 && !input.confirmOutOfRange) {
      throw new AppError(422, 'OUT_OF_RANGE_CONFIRM_REQUIRED', warnings[0]!, { warnings });
    }

    const { bpThresholds, preferredUnits, userNameMap } = await loadPatientAndUserNames(familyGroupId, patientId);
    const bpClass =
      vitalType.key === 'blood_pressure' && input.valueSecondary != null
        ? classifyBloodPressure(input.valuePrimary, input.valueSecondary, bpThresholds)
        : null;

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.vitalReading.create({
        data: {
          familyGroupId,
          patientId,
          vitalTypeId: vitalType.id,
          valuePrimary: input.valuePrimary,
          valueSecondary: vitalType.key === 'blood_pressure' ? input.valueSecondary ?? null : null,
          pulse: vitalType.key === 'blood_pressure' ? input.pulse ?? null : null,
          unit: resolvedUnit,
          measuredAt: input.measuredAt ? new Date(input.measuredAt) : new Date(),
          context: input.context ?? null,
          notes: input.notes ?? null,
          outOfRangeConfirm: warnings.length > 0 && input.confirmOutOfRange,
          recordedBy: user.id,
        },
        include: { vitalType: { select: { key: true, name: true, unit: true } } },
      });

      // Immediate safety alert for hypertensive crisis readings (never waits for scheduler)
      if (bpClass?.isCrisis) {
        await tx.alert.create({
          data: {
            familyGroupId,
            patientId,
            type: 'out_of_range_vital',
            severity: 'critical',
            message: `Critical blood pressure reading (${row.valuePrimary}/${row.valueSecondary} mmHg). ${BP_CRISIS_MESSAGE}`,
            dedupeKey: `bp_crisis:${row.id}`,
          },
        });
      }

      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'vital_created',
        entity: 'VitalReading',
        entityId: row.id,
        details: {
          vitalKey: vitalType.key,
          outOfRangeConfirmed: row.outOfRangeConfirm,
          isCrisis: bpClass?.isCrisis ?? false,
        },
      });

      return row;
    });

    const dto = mapVitalReadingDto(created, userNameMap, bpThresholds, preferredUnits);
    res.status(201).json({
      reading: dto,
      bpCrisisWarning: bpClass?.isCrisis
        ? { message: BP_CRISIS_MESSAGE, emergencyNote: BP_CRISIS_EMERGENCY_NOTE }
        : null,
    });
  }),
);

vitalsRouter.patch(
  '/:id',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = updateVitalReadingSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const existing = await prisma.vitalReading.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
      include: { vitalType: true },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Vital reading not found.');

    if (user.role !== 'patient' && existing.recordedBy !== user.id) {
      throw new AppError(403, 'FORBIDDEN', 'Only the Patient or the author can edit this reading.');
    }

    const nextUnit = resolveValidUnit(existing.vitalType.key, existing.vitalType.unit, input.unit ?? existing.unit);
    if (!nextUnit) {
      throw new AppError(400, 'INVALID_UNIT', `Unit is not valid for ${existing.vitalType.name}.`);
    }

    const nextPrimary = input.valuePrimary ?? existing.valuePrimary;
    const nextSecondary =
      existing.vitalType.key === 'blood_pressure'
        ? input.valueSecondary !== undefined
          ? input.valueSecondary
          : existing.valueSecondary
        : null;
    const nextPulse =
      existing.vitalType.key === 'blood_pressure'
        ? input.pulse !== undefined
          ? input.pulse
          : existing.pulse
        : null;

    if (existing.vitalType.key === 'blood_pressure' && nextSecondary === null) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Diastolic blood pressure is required for a BP reading.');
    }

    const warnings = checkPlausibleRange({
      vitalType: existing.vitalType,
      valuePrimary: nextPrimary,
      valueSecondary: nextSecondary,
      pulse: nextPulse,
      unit: nextUnit,
    });

    if (warnings.length > 0 && !input.confirmOutOfRange) {
      throw new AppError(422, 'OUT_OF_RANGE_CONFIRM_REQUIRED', warnings[0]!, { warnings });
    }

    const { bpThresholds, preferredUnits, userNameMap } = await loadPatientAndUserNames(familyGroupId, patientId);
    const bpClass =
      existing.vitalType.key === 'blood_pressure' && nextSecondary !== null
        ? classifyBloodPressure(nextPrimary, nextSecondary, bpThresholds)
        : null;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.vitalReading.update({
        where: { id: existing.id },
        data: {
          valuePrimary: nextPrimary,
          valueSecondary: nextSecondary,
          pulse: nextPulse,
          unit: nextUnit,
          ...(input.measuredAt !== undefined ? { measuredAt: new Date(input.measuredAt) } : {}),
          ...(input.context !== undefined ? { context: input.context } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          outOfRangeConfirm: warnings.length > 0 && input.confirmOutOfRange,
        },
        include: { vitalType: { select: { key: true, name: true, unit: true } } },
      });

      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'vital_updated',
        entity: 'VitalReading',
        entityId: row.id,
        details: { updatedFields: Object.keys(input), isCrisis: bpClass?.isCrisis ?? false },
      });

      return row;
    });

    res.json({
      reading: mapVitalReadingDto(updated, userNameMap, bpThresholds, preferredUnits),
      bpCrisisWarning: bpClass?.isCrisis
        ? { message: BP_CRISIS_MESSAGE, emergencyNote: BP_CRISIS_EMERGENCY_NOTE }
        : null,
    });
  }),
);

vitalsRouter.delete(
  '/:id',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const existing = await prisma.vitalReading.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
      include: { vitalType: { select: { key: true } } },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Vital reading not found.');

    if (user.role !== 'patient' && existing.recordedBy !== user.id) {
      throw new AppError(403, 'FORBIDDEN', 'Only the Patient or the author can delete this reading.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.vitalReading.update({
        where: { id: existing.id },
        data: { deletedAt: new Date() },
      });
      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'vital_deleted',
        entity: 'VitalReading',
        entityId: existing.id,
        details: { vitalKey: existing.vitalType.key },
      });
    });

    res.json({ ok: true });
  }),
);
