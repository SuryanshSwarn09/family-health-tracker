import { z } from 'zod';

export const MEDICINE_FORMS = ['tablet', 'capsule', 'syrup', 'injection', 'drops', 'other'] as const;
export type MedicineForm = (typeof MEDICINE_FORMS)[number];

export const MEDICINE_TIMINGS = ['before_food', 'with_food', 'after_food', 'any_time'] as const;
export type MedicineTiming = (typeof MEDICINE_TIMINGS)[number];

export const MEDICINE_STATUSES = ['active', 'paused', 'stopped'] as const;
export type MedicineStatus = (typeof MEDICINE_STATUSES)[number];

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');
const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm 24-hour time format');

export const scheduleConfigSchema = z.object({
  timesOfDay: z
    .array(timeOfDaySchema)
    .min(1, 'Add at least one scheduled time')
    .max(12, 'Maximum 12 doses per day')
    .refine((arr) => new Set(arr).size === arr.length, 'Duplicate schedule times are not allowed'),
  daysOfWeek: z
    .array(z.number().int().min(0).max(6))
    .min(1, 'Select at least one day of the week')
    .max(7)
    .default([0, 1, 2, 3, 4, 5, 6]),
});

export const createMedicineSchema = z
  .object({
    name: z.string().trim().min(1, 'Medicine name is required').max(120),
    genericName: z.string().trim().max(120).nullable().optional(),
    strength: z.string().trim().min(1, 'Strength is required (e.g. 5 mg)').max(60),
    form: z.enum(MEDICINE_FORMS),
    doseAmount: z.number().finite().positive('Dose per intake must be greater than zero').max(1000),
    doseUnit: z.string().trim().min(1, 'Dose unit is required').max(30),
    timing: z.enum(MEDICINE_TIMINGS).default('any_time'),
    timesOfDay: scheduleConfigSchema.shape.timesOfDay,
    daysOfWeek: scheduleConfigSchema.shape.daysOfWeek,
    startingStock: z.number().finite().min(0, 'Stock cannot be negative').max(100000),
    reorderThresholdDays: z.number().int().min(1).max(90).default(7),
    expiryDate: dateOnlySchema.nullable().optional(),
    pharmacy: z.string().trim().max(160).nullable().optional(),
    prescriber: z.string().trim().max(160).nullable().optional(),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema.nullable().optional(),
    instructions: z.string().trim().max(500).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    confirmDuplicate: z.boolean().optional().default(false),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, {
    message: 'End date cannot be earlier than start date',
  });

export const updateMedicineSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  genericName: z.string().trim().max(120).nullable().optional(),
  strength: z.string().trim().min(1).max(60).optional(),
  form: z.enum(MEDICINE_FORMS).optional(),
  doseAmount: z.number().finite().positive().max(1000).optional(),
  doseUnit: z.string().trim().min(1).max(30).optional(),
  timing: z.enum(MEDICINE_TIMINGS).optional(),
  timesOfDay: scheduleConfigSchema.shape.timesOfDay.optional(),
  daysOfWeek: scheduleConfigSchema.shape.daysOfWeek.optional(),
  reorderThresholdDays: z.number().int().min(1).max(90).optional(),
  expiryDate: dateOnlySchema.nullable().optional(),
  pharmacy: z.string().trim().max(160).nullable().optional(),
  prescriber: z.string().trim().max(160).nullable().optional(),
  startDate: dateOnlySchema.optional(),
  endDate: dateOnlySchema.nullable().optional(),
  status: z.enum(MEDICINE_STATUSES).optional(),
  instructions: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const stopMedicineSchema = z.object({
  endDate: dateOnlySchema.optional(),
  reason: z.string().trim().max(500).optional(),
});

export const createPausePeriodSchema = z
  .object({
    medicineId: z.string().uuid().nullable().optional(),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    reason: z.string().trim().min(1, 'Please enter a reason for pausing').max(500),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'End date cannot be earlier than start date',
  });
