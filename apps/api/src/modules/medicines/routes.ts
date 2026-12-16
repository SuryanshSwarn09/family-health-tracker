import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { DateTime } from 'luxon';
import {
  createMedicineSchema,
  createPausePeriodSchema,
  roundQty,
  safeJsonParse,
  stopMedicineSchema,
  toNumber,
  updateMedicineSchema,
  type MedicineDto,
  type MedicineForm,
  type MedicineStatus,
  type MedicineTiming,
  type PausePeriodDto,
} from '@fht/shared';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { getPrisma } from '../../lib/prisma.js';
import { getStorageDriver, sniffImageType } from '../../lib/storage/index.js';
import { requireAuth, requireCsrf, requirePasswordChanged, requireRole } from '../../middleware/auth.js';

export const medicinesRouter = Router();
export const pausesRouter = Router();

medicinesRouter.use(requireAuth, requirePasswordChanged);
pausesRouter.use(requireAuth, requirePasswordChanged);

const uploadPhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

function mapMedicineDto(row: {
  id: string;
  name: string;
  genericName: string | null;
  strength: string;
  form: string;
  doseAmount: { toString(): string };
  doseUnit: string;
  timing: string;
  instructions: string | null;
  prescriber: string | null;
  pharmacy: string | null;
  startDate: string;
  endDate: string | null;
  status: string;
  notes: string | null;
  photoStorageKey: string | null;
  recordedBy: string;
  createdAt: Date;
  updatedAt: Date;
  schedules: {
    id: string;
    timeOfDay: string;
    daysOfWeekJson: string;
    doseAmount: { toString(): string };
    isActive: boolean;
  }[];
  stockItem: {
    id: string;
    quantity: { toString(): string };
    unit: string;
    reorderThresholdDays: number;
    expiryDate: string | null;
    pharmacy: string | null;
  } | null;
}): MedicineDto {
  return {
    id: row.id,
    name: row.name,
    genericName: row.genericName,
    strength: row.strength,
    form: row.form as MedicineForm,
    doseAmount: roundQty(toNumber(row.doseAmount)),
    doseUnit: row.doseUnit,
    timing: row.timing as MedicineTiming,
    instructions: row.instructions,
    prescriber: row.prescriber,
    pharmacy: row.pharmacy,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status as MedicineStatus,
    notes: row.notes,
    hasPhoto: Boolean(row.photoStorageKey),
    photoUrl: row.photoStorageKey ? `/api/v1/medicines/${row.id}/photo?v=${row.updatedAt.getTime()}` : null,
    schedules: row.schedules
      .filter((s) => s.isActive)
      .sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay))
      .map((s) => ({
        id: s.id,
        timeOfDay: s.timeOfDay,
        daysOfWeek: safeJsonParse<number[]>(s.daysOfWeekJson, [0, 1, 2, 3, 4, 5, 6]),
        doseAmount: roundQty(toNumber(s.doseAmount)),
        isActive: s.isActive,
      })),
    stock: row.stockItem
      ? {
          id: row.stockItem.id,
          quantity: roundQty(toNumber(row.stockItem.quantity)),
          unit: row.stockItem.unit,
          reorderThresholdDays: row.stockItem.reorderThresholdDays,
          expiryDate: row.stockItem.expiryDate,
          pharmacy: row.stockItem.pharmacy,
        }
      : null,
    recordedBy: row.recordedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

medicinesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    const status = typeof req.query.status === 'string' && ['active', 'paused', 'stopped'].includes(req.query.status)
      ? req.query.status
      : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const rows = await prisma.medicine.findMany({
      where: {
        familyGroupId,
        patientId,
        deletedAt: null,
        ...(status ? { status } : {}),
      },
      include: { schedules: true, stockItem: true },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });

    const filtered = search
      ? rows.filter(
          (r) =>
            r.name.toLowerCase().includes(search) ||
            (r.genericName ?? '').toLowerCase().includes(search) ||
            r.strength.toLowerCase().includes(search),
        )
      : rows;

    res.json({ medicines: filtered.map(mapMedicineDto) });
  }),
);

medicinesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    const row = await prisma.medicine.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
      include: { schedules: true, stockItem: true },
    });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Medicine not found.');
    res.json({ medicine: mapMedicineDto(row) });
  }),
);

medicinesRouter.post(
  '/',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = createMedicineSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    // Warn if an active medicine with same name and strength already exists (case-insensitive)
    const activeRows = await prisma.medicine.findMany({
      where: { familyGroupId, patientId, status: 'active', deletedAt: null },
      select: { id: true, name: true, strength: true },
    });
    const duplicate = activeRows.find(
      (m) =>
        m.name.trim().toLowerCase() === input.name.toLowerCase() &&
        m.strength.trim().toLowerCase() === input.strength.toLowerCase(),
    );
    if (duplicate && !input.confirmDuplicate) {
      throw new AppError(
        409,
        'DUPLICATE_MEDICINE_CONFIRM_REQUIRED',
        `An active medicine named "${duplicate.name} ${duplicate.strength}" already exists.`,
        { existingMedicineId: duplicate.id },
      );
    }

    const uniqueDays = [...new Set(input.daysOfWeek)].sort((a, b) => a - b);

    const created = await prisma.$transaction(async (tx) => {
      const med = await tx.medicine.create({
        data: {
          familyGroupId,
          patientId,
          name: input.name,
          genericName: input.genericName ?? null,
          strength: input.strength,
          form: input.form,
          doseAmount: roundQty(input.doseAmount),
          doseUnit: input.doseUnit,
          timing: input.timing,
          instructions: input.instructions ?? null,
          prescriber: input.prescriber ?? null,
          pharmacy: input.pharmacy ?? null,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          status: 'active',
          notes: input.notes ?? null,
          recordedBy: user.id,
        },
      });

      for (const timeOfDay of [...input.timesOfDay].sort()) {
        await tx.scheduleEntry.create({
          data: {
            medicineId: med.id,
            timeOfDay,
            daysOfWeekJson: JSON.stringify(uniqueDays),
            doseAmount: roundQty(input.doseAmount),
            isActive: true,
          },
        });
      }

      const stock = await tx.stockItem.create({
        data: {
          familyGroupId,
          medicineId: med.id,
          quantity: roundQty(input.startingStock),
          unit: input.doseUnit,
          reorderThresholdDays: input.reorderThresholdDays,
          expiryDate: input.expiryDate ?? null,
          pharmacy: input.pharmacy ?? null,
          lastRefillDate: input.startDate,
          lastRefillQty: roundQty(input.startingStock),
        },
      });

      await tx.stockLedger.create({
        data: {
          familyGroupId,
          stockItemId: stock.id,
          changeAmount: roundQty(input.startingStock),
          balanceAfter: roundQty(input.startingStock),
          source: 'refill',
          reason: 'Initial starting stock',
          createdBy: user.id,
        },
      });

      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'medicine_created',
        entity: 'Medicine',
        entityId: med.id,
        details: { name: med.name, strength: med.strength, timesCount: input.timesOfDay.length },
      });

      return tx.medicine.findUniqueOrThrow({
        where: { id: med.id },
        include: { schedules: true, stockItem: true },
      });
    });

    res.status(201).json({ medicine: mapMedicineDto(created) });
  }),
);

medicinesRouter.patch(
  '/:id',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = updateMedicineSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const existing = await prisma.medicine.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
      include: { schedules: true, stockItem: true },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Medicine not found.');

    const updated = await prisma.$transaction(async (tx) => {
      await tx.medicine.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.genericName !== undefined ? { genericName: input.genericName } : {}),
          ...(input.strength !== undefined ? { strength: input.strength } : {}),
          ...(input.form !== undefined ? { form: input.form } : {}),
          ...(input.doseAmount !== undefined ? { doseAmount: roundQty(input.doseAmount) } : {}),
          ...(input.doseUnit !== undefined ? { doseUnit: input.doseUnit } : {}),
          ...(input.timing !== undefined ? { timing: input.timing } : {}),
          ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
          ...(input.prescriber !== undefined ? { prescriber: input.prescriber } : {}),
          ...(input.pharmacy !== undefined ? { pharmacy: input.pharmacy } : {}),
          ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
          ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });

      if (existing.stockItem) {
        await tx.stockItem.update({
          where: { id: existing.stockItem.id },
          data: {
            ...(input.reorderThresholdDays !== undefined ? { reorderThresholdDays: input.reorderThresholdDays } : {}),
            ...(input.expiryDate !== undefined ? { expiryDate: input.expiryDate } : {}),
            ...(input.pharmacy !== undefined ? { pharmacy: input.pharmacy } : {}),
            ...(input.doseUnit !== undefined ? { unit: input.doseUnit } : {}),
          },
        });
      }

      // Preserve DoseLog history by deactivating removed entries rather than deleting them
      if (input.timesOfDay !== undefined || input.daysOfWeek !== undefined || input.doseAmount !== undefined) {
        const activeSchedules = existing.schedules.filter((s) => s.isActive);
        const nextTimes = input.timesOfDay ? [...input.timesOfDay].sort() : activeSchedules.map((s) => s.timeOfDay).sort();
        const nextDays = input.daysOfWeek
          ? [...new Set(input.daysOfWeek)].sort((a, b) => a - b)
          : safeJsonParse<number[]>(activeSchedules[0]?.daysOfWeekJson, [0, 1, 2, 3, 4, 5, 6]);
        const nextDose = roundQty(input.doseAmount ?? toNumber(existing.doseAmount));
        const nextDaysJson = JSON.stringify(nextDays);

        const wanted = new Set(nextTimes);
        for (const s of activeSchedules) {
          if (!wanted.has(s.timeOfDay)) {
            await tx.scheduleEntry.update({ where: { id: s.id }, data: { isActive: false } });
          } else {
            await tx.scheduleEntry.update({
              where: { id: s.id },
              data: { daysOfWeekJson: nextDaysJson, doseAmount: nextDose },
            });
          }
        }
        const existingTimes = new Set(activeSchedules.map((s) => s.timeOfDay));
        for (const time of nextTimes) {
          if (!existingTimes.has(time)) {
            await tx.scheduleEntry.create({
              data: {
                medicineId: existing.id,
                timeOfDay: time,
                daysOfWeekJson: nextDaysJson,
                doseAmount: nextDose,
                isActive: true,
              },
            });
          }
        }
      }

      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'medicine_updated',
        entity: 'Medicine',
        entityId: existing.id,
        details: { updatedFields: Object.keys(input) },
      });

      return tx.medicine.findUniqueOrThrow({
        where: { id: existing.id },
        include: { schedules: true, stockItem: true },
      });
    });

    res.json({ medicine: mapMedicineDto(updated) });
  }),
);

medicinesRouter.post(
  '/:id/stop',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = stopMedicineSchema.parse(req.body ?? {});
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    const existing = await prisma.medicine.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Medicine not found.');

    const profile = await prisma.patientProfile.findUnique({ where: { id: patientId } });
    const tz = profile?.timezone ?? 'UTC';
    const endDate = input.endDate ?? DateTime.now().setZone(tz).toISODate()!;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.medicine.update({
        where: { id: existing.id },
        data: { status: 'stopped', endDate },
        include: { schedules: true, stockItem: true },
      });
      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'medicine_stopped',
        entity: 'Medicine',
        entityId: existing.id,
        details: { endDate, reason: input.reason ?? null },
      });
      return row;
    });

    res.json({ medicine: mapMedicineDto(updated) });
  }),
);

medicinesRouter.delete(
  '/:id',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;
    const existing = await prisma.medicine.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Medicine not found.');

    await prisma.$transaction(async (tx) => {
      await tx.medicine.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), status: 'stopped' },
      });
      await writeAuditLog(tx, {
        familyGroupId,
        userId: user.id,
        action: 'medicine_deleted',
        entity: 'Medicine',
        entityId: existing.id,
        details: { name: existing.name },
      });
    });

    res.json({ ok: true });
  }),
);

medicinesRouter.post(
  '/:id/photo',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  uploadPhoto.single('photo'),
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;
    const existing = await prisma.medicine.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Medicine not found.');

    if (!req.file) {
      throw new AppError(400, 'PHOTO_REQUIRED', 'Please attach an image file (JPG, PNG, or WebP, max 5 MB).');
    }

    const detected = sniffImageType(req.file.buffer);
    if (!detected) {
      throw new AppError(400, 'INVALID_IMAGE_TYPE', 'Only real JPG, PNG, or WebP image files are allowed.');
    }

    const storageKey = `photos/${patientId}/${crypto.randomUUID()}.${detected.ext}`;
    const storage = getStorageDriver();
    await storage.putEncrypted(storageKey, req.file.buffer);

    if (existing.photoStorageKey) {
      await storage.delete(existing.photoStorageKey).catch(() => undefined);
    }

    const updated = await prisma.medicine.update({
      where: { id: existing.id },
      data: { photoStorageKey: storageKey, photoMime: detected.mime },
      include: { schedules: true, stockItem: true },
    });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'medicine_photo_uploaded',
      entity: 'Medicine',
      entityId: existing.id,
      details: { mime: detected.mime, sizeBytes: req.file.size },
    });

    res.json({ medicine: mapMedicineDto(updated) });
  }),
);

medicinesRouter.get(
  '/:id/photo',
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    const existing = await prisma.medicine.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
      select: { photoStorageKey: true, photoMime: true },
    });
    if (!existing || !existing.photoStorageKey) {
      throw new AppError(404, 'NOT_FOUND', 'Medicine photo not found.');
    }

    const storage = getStorageDriver();
    const decrypted = await storage.getDecrypted(existing.photoStorageKey);

    res.setHeader('Content-Type', existing.photoMime ?? 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(decrypted);
  }),
);

medicinesRouter.delete(
  '/:id/photo',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;
    const existing = await prisma.medicine.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, deletedAt: null },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Medicine not found.');
    if (existing.photoStorageKey) {
      await getStorageDriver().delete(existing.photoStorageKey).catch(() => undefined);
    }
    await prisma.medicine.update({
      where: { id: existing.id },
      data: { photoStorageKey: null, photoMime: null },
    });
    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'medicine_photo_removed',
      entity: 'Medicine',
      entityId: existing.id,
    });
    res.json({ ok: true });
  }),
);

// === Pause Periods ===

pausesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId } = req.auth!;
    const [rows, users] = await Promise.all([
      prisma.pausePeriod.findMany({
        where: { familyGroupId, patientId, cancelledAt: null },
        include: { medicine: { select: { name: true, strength: true } } },
        orderBy: { startDate: 'desc' },
      }),
      prisma.user.findMany({ where: { familyGroupId }, select: { id: true, name: true } }),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u.name]));
    const items: PausePeriodDto[] = rows.map((r) => ({
      id: r.id,
      medicineId: r.medicineId,
      medicineName: r.medicine ? `${r.medicine.name} ${r.medicine.strength}` : null,
      startDate: r.startDate,
      endDate: r.endDate,
      reason: r.reason,
      createdBy: r.createdBy,
      createdByName: userMap.get(r.createdBy) ?? 'Family member',
      createdAt: r.createdAt.toISOString(),
      cancelledAt: r.cancelledAt?.toISOString() ?? null,
    }));
    res.json({ pauses: items });
  }),
);

pausesRouter.post(
  '/',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const input = createPausePeriodSchema.parse(req.body);
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;

    let medicineName: string | null = null;
    if (input.medicineId) {
      const med = await prisma.medicine.findFirst({
        where: { id: input.medicineId, familyGroupId, patientId, deletedAt: null },
      });
      if (!med) throw new AppError(404, 'NOT_FOUND', 'Medicine not found.');
      medicineName = `${med.name} ${med.strength}`;
    }

    const created = await prisma.pausePeriod.create({
      data: {
        familyGroupId,
        patientId,
        medicineId: input.medicineId ?? null,
        startDate: input.startDate,
        endDate: input.endDate,
        reason: input.reason,
        createdBy: user.id,
      },
    });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'pause_period_created',
      entity: 'PausePeriod',
      entityId: created.id,
      details: {
        scope: created.medicineId ? 'single_medicine' : 'all_medicines',
        startDate: created.startDate,
        endDate: created.endDate,
      },
    });

    res.status(201).json({
      pause: {
        id: created.id,
        medicineId: created.medicineId,
        medicineName,
        startDate: created.startDate,
        endDate: created.endDate,
        reason: created.reason,
        createdBy: created.createdBy,
        createdByName: user.name,
        createdAt: created.createdAt.toISOString(),
        cancelledAt: null,
      } satisfies PausePeriodDto,
    });
  }),
);

pausesRouter.delete(
  '/:id',
  requireRole('patient', 'caregiver'),
  requireCsrf,
  asyncHandler(async (req, res) => {
    const prisma = getPrisma();
    const { familyGroupId, patientId, user } = req.auth!;
    const existing = await prisma.pausePeriod.findFirst({
      where: { id: req.params.id!, familyGroupId, patientId, cancelledAt: null },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Pause period not found.');

    await prisma.pausePeriod.update({
      where: { id: existing.id },
      data: { cancelledAt: new Date() },
    });

    await writeAuditLog(prisma, {
      familyGroupId,
      userId: user.id,
      action: 'pause_period_cancelled',
      entity: 'PausePeriod',
      entityId: existing.id,
    });

    res.json({ ok: true });
  }),
);
