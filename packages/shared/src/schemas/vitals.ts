import { z } from 'zod';

export const VITAL_CONTEXTS = [
  'morning',
  'evening',
  'before_medicine',
  'after_medicine',
  'resting',
  'after_activity',
  'other',
] as const;
export type VitalContext = (typeof VITAL_CONTEXTS)[number];

export interface BuiltinVitalDef {
  key: string;
  name: string;
  unit: string;
  minPlausible: number;
  maxPlausible: number;
  normalMin: number | null;
  normalMax: number | null;
}

export const BUILTIN_VITAL_TYPES: BuiltinVitalDef[] = [
  {
    key: 'blood_pressure',
    name: 'Blood pressure',
    unit: 'mmHg',
    minPlausible: 60,
    maxPlausible: 260,
    normalMin: 90,
    normalMax: 119,
  },
  {
    key: 'heart_rate',
    name: 'Heart rate / Pulse',
    unit: 'bpm',
    minPlausible: 30,
    maxPlausible: 220,
    normalMin: 60,
    normalMax: 100,
  },
  {
    key: 'weight',
    name: 'Weight',
    unit: 'kg',
    minPlausible: 20,
    maxPlausible: 300,
    normalMin: null,
    normalMax: null,
  },
  {
    key: 'blood_sugar',
    name: 'Blood sugar',
    unit: 'mg/dL',
    minPlausible: 20,
    maxPlausible: 600,
    normalMin: 70,
    normalMax: 140,
  },
  {
    key: 'temperature',
    name: 'Body temperature',
    unit: 'C',
    minPlausible: 32,
    maxPlausible: 43,
    normalMin: 36.1,
    normalMax: 37.2,
  },
  {
    key: 'spo2',
    name: 'SpO2 (Oxygen saturation)',
    unit: '%',
    minPlausible: 50,
    maxPlausible: 100,
    normalMin: 95,
    normalMax: 100,
  },
];

export const BP_SECONDARY_PLAUSIBLE = { min: 30, max: 160 };
export const BP_PULSE_PLAUSIBLE = { min: 30, max: 220 };

export const createVitalTypeSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80),
    unit: z.string().trim().min(1, 'Unit is required').max(20),
    minPlausible: z.number().finite(),
    maxPlausible: z.number().finite(),
    normalMin: z.number().finite().nullable().optional(),
    normalMax: z.number().finite().nullable().optional(),
  })
  .refine((v) => v.minPlausible < v.maxPlausible, {
    message: 'Minimum plausible value must be less than maximum plausible value',
  })
  .refine(
    (v) =>
      v.normalMin === undefined ||
      v.normalMin === null ||
      v.normalMax === undefined ||
      v.normalMax === null ||
      v.normalMin <= v.normalMax,
    { message: 'Normal minimum must be less than or equal to normal maximum' },
  );

export const updateVitalTypeSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    unit: z.string().trim().min(1).max(20).optional(),
    minPlausible: z.number().finite().optional(),
    maxPlausible: z.number().finite().optional(),
    normalMin: z.number().finite().nullable().optional(),
    normalMax: z.number().finite().nullable().optional(),
    isActive: z.boolean().optional(),
  });

export const createVitalReadingSchema = z.object({
  vitalTypeId: z.string().uuid('Invalid vital type'),
  valuePrimary: z.number().finite('Enter a valid number').positive('Value must be greater than zero'),
  valueSecondary: z.number().finite().positive().nullable().optional(),
  pulse: z.number().int().positive().nullable().optional(),
  unit: z.string().trim().min(1).max(20).optional(),
  measuredAt: z.string().datetime({ offset: true }).optional(),
  context: z.enum(VITAL_CONTEXTS).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  confirmOutOfRange: z.boolean().optional().default(false),
});

export const updateVitalReadingSchema = z.object({
  valuePrimary: z.number().finite().positive().optional(),
  valueSecondary: z.number().finite().positive().nullable().optional(),
  pulse: z.number().int().positive().nullable().optional(),
  unit: z.string().trim().min(1).max(20).optional(),
  measuredAt: z.string().datetime({ offset: true }).optional(),
  context: z.enum(VITAL_CONTEXTS).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  confirmOutOfRange: z.boolean().optional().default(false),
});

export const vitalsQuerySchema = z.object({
  vitalTypeId: z.string().uuid().optional(),
  vitalKey: z.string().trim().max(64).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  sortBy: z.enum(['measuredAt', 'valuePrimary', 'createdAt']).optional().default('measuredAt'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
