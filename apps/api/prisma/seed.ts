import {
  DEFAULT_BP_THRESHOLDS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PREFERRED_UNITS,
} from '@fht/shared';
import { getEnv } from '../src/config/env.js';
import { generateTemporaryPassword, hashPassword } from '../src/lib/crypto.js';
import { getPrisma, disconnectPrisma } from '../src/lib/prisma.js';
import { ensureBuiltinVitalTypes } from '../src/modules/vitals/service.js';

async function seedDemoVitals(
  prisma: ReturnType<typeof getPrisma>,
  familyGroupId: string,
  patientId: string,
  patientUserId: string,
) {
  await ensureBuiltinVitalTypes(prisma, familyGroupId, patientId);

  const existingReadings = await prisma.vitalReading.count({ where: { patientId } });
  if (existingReadings > 0) {
    console.log(`Vitals already seeded (${existingReadings} readings). Skipping.`);
    return;
  }

  const types = await prisma.vitalType.findMany({ where: { patientId } });
  const typeByKey = new Map(types.map((t) => [t.key, t]));
  const bpType = typeByKey.get('blood_pressure');
  const hrType = typeByKey.get('heart_rate');
  const wtType = typeByKey.get('weight');
  const bgType = typeByKey.get('blood_sugar');
  const tmpType = typeByKey.get('temperature');
  const spo2Type = typeByKey.get('spo2');

  const now = new Date();
  const readings: Parameters<typeof prisma.vitalReading.createMany>[0]['data'] = [];

  for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
    const base = new Date(now);
    base.setUTCDate(base.getUTCDate() - daysAgo);

    if (bpType) {
      // Deterministic, realistic variation spanning normal, elevated, stage 1, and occasional stage 2
      const morningTime = new Date(base);
      morningTime.setUTCHours(2, 30 + (daysAgo % 15), 0, 0); // ~08:00 IST
      const eveningTime = new Date(base);
      eveningTime.setUTCHours(14, 15 + (daysAgo % 20), 0, 0); // ~19:45 IST

      const wave = Math.sin(daysAgo * 0.45);
      const mSys = Math.round(126 + wave * 12 + (daysAgo % 5 === 0 ? 10 : 0));
      const mDia = Math.round(78 + wave * 7 + (daysAgo % 6 === 0 ? 6 : 0));
      const mPulse = Math.round(70 + (daysAgo % 8));

      readings.push({
        familyGroupId,
        patientId,
        vitalTypeId: bpType.id,
        valuePrimary: mSys,
        valueSecondary: mDia,
        pulse: mPulse,
        unit: 'mmHg',
        measuredAt: morningTime,
        context: 'morning',
        notes: daysAgo % 7 === 0 ? 'Measured seated after 5 min rest' : null,
        outOfRangeConfirm: false,
        recordedBy: patientUserId,
      });

      const eSys = Math.round(130 + wave * 11);
      const eDia = Math.round(80 + wave * 6);
      const ePulse = Math.round(73 + (daysAgo % 7));
      readings.push({
        familyGroupId,
        patientId,
        vitalTypeId: bpType.id,
        valuePrimary: eSys,
        valueSecondary: eDia,
        pulse: ePulse,
        unit: 'mmHg',
        measuredAt: eveningTime,
        context: 'evening',
        notes: null,
        outOfRangeConfirm: false,
        recordedBy: patientUserId,
      });
    }

    if (wtType && daysAgo % 5 === 0) {
      const wtTime = new Date(base);
      wtTime.setUTCHours(2, 0, 0, 0);
      readings.push({
        familyGroupId,
        patientId,
        vitalTypeId: wtType.id,
        valuePrimary: Number((66.8 - (29 - daysAgo) * 0.02 + (daysAgo % 3 === 0 ? 0.3 : -0.1)).toFixed(1)),
        unit: 'kg',
        measuredAt: wtTime,
        context: 'morning',
        recordedBy: patientUserId,
      });
    }

    if (bgType && daysAgo % 4 === 0) {
      const bgTime = new Date(base);
      bgTime.setUTCHours(2, 15, 0, 0);
      readings.push({
        familyGroupId,
        patientId,
        vitalTypeId: bgType.id,
        valuePrimary: 102 + (daysAgo % 25),
        unit: 'mg/dL',
        measuredAt: bgTime,
        context: 'before_medicine',
        recordedBy: patientUserId,
      });
    }

    if (hrType && daysAgo % 6 === 0) {
      const hrTime = new Date(base);
      hrTime.setUTCHours(10, 0, 0, 0);
      readings.push({
        familyGroupId,
        patientId,
        vitalTypeId: hrType.id,
        valuePrimary: 68 + (daysAgo % 12),
        unit: 'bpm',
        measuredAt: hrTime,
        context: 'resting',
        recordedBy: patientUserId,
      });
    }

    if (tmpType && daysAgo % 10 === 0) {
      const tTime = new Date(base);
      tTime.setUTCHours(11, 0, 0, 0);
      readings.push({
        familyGroupId,
        patientId,
        vitalTypeId: tmpType.id,
        valuePrimary: Number((36.5 + (daysAgo % 3) * 0.1).toFixed(1)),
        unit: 'C',
        measuredAt: tTime,
        context: 'resting',
        recordedBy: patientUserId,
      });
    }

    if (spo2Type && daysAgo % 7 === 0) {
      const sTime = new Date(base);
      sTime.setUTCHours(11, 30, 0, 0);
      readings.push({
        familyGroupId,
        patientId,
        vitalTypeId: spo2Type.id,
        valuePrimary: 97 + (daysAgo % 3),
        unit: '%',
        measuredAt: sTime,
        context: 'resting',
        recordedBy: patientUserId,
      });
    }
  }

  await prisma.vitalReading.createMany({ data: readings });
  console.log(`Seeded ${readings.length} vital readings across 30 days.`);
}

async function seedDemoMedicines(
  prisma: ReturnType<typeof getPrisma>,
  familyGroupId: string,
  patientId: string,
  patientUserId: string,
) {
  const existing = await prisma.medicine.count({ where: { patientId } });
  if (existing > 0) {
    console.log(`Medicines already seeded (${existing}). Skipping.`);
    return;
  }

  const startD = new Date();
  startD.setUTCDate(startD.getUTCDate() - 35);
  const startDate = startD.toISOString().slice(0, 10);

  const expirySoon = new Date();
  expirySoon.setUTCDate(expirySoon.getUTCDate() + 18);
  const expirySoonStr = expirySoon.toISOString().slice(0, 10);

  const expiryFar = new Date();
  expiryFar.setUTCDate(expiryFar.getUTCDate() + 240);
  const expiryFarStr = expiryFar.toISOString().slice(0, 10);

  const defs = [
    {
      name: 'Amlodipine',
      genericName: 'Amlodipine besylate',
      strength: '5 mg',
      form: 'tablet',
      doseAmount: 1,
      doseUnit: 'tablet',
      timing: 'after_food',
      times: ['08:00'],
      startingStock: 5, // triggers low-stock alert (< 7 days left)
      reorderDays: 7,
      expiryDate: expirySoonStr,
      pharmacy: 'City Care Pharmacy',
      prescriber: 'Dr. Meera Nair',
      notes: 'Blood pressure support — morning dose',
    },
    {
      name: 'Metformin',
      genericName: 'Metformin hydrochloride',
      strength: '500 mg',
      form: 'tablet',
      doseAmount: 1,
      doseUnit: 'tablet',
      timing: 'with_food',
      times: ['08:00', '20:00'],
      startingStock: 42,
      reorderDays: 7,
      expiryDate: expiryFarStr,
      pharmacy: 'City Care Pharmacy',
      prescriber: 'Dr. Meera Nair',
      notes: 'Take with breakfast and dinner',
    },
    {
      name: 'Atorvastatin',
      genericName: 'Atorvastatin calcium',
      strength: '10 mg',
      form: 'tablet',
      doseAmount: 1,
      doseUnit: 'tablet',
      timing: 'after_food',
      times: ['21:00'],
      startingStock: 26,
      reorderDays: 7,
      expiryDate: expiryFarStr,
      pharmacy: 'City Care Pharmacy',
      prescriber: 'Dr. Meera Nair',
      notes: 'Evening cholesterol medicine',
    },
  ];

  let firstMedId = '';
  for (const d of defs) {
    const med = await prisma.medicine.create({
      data: {
        familyGroupId,
        patientId,
        name: d.name,
        genericName: d.genericName,
        strength: d.strength,
        form: d.form,
        doseAmount: d.doseAmount,
        doseUnit: d.doseUnit,
        timing: d.timing,
        prescriber: d.prescriber,
        pharmacy: d.pharmacy,
        startDate,
        status: 'active',
        notes: d.notes,
        recordedBy: patientUserId,
      },
    });
    if (!firstMedId) firstMedId = med.id;

    for (const time of d.times) {
      await prisma.scheduleEntry.create({
        data: {
          medicineId: med.id,
          timeOfDay: time,
          daysOfWeekJson: JSON.stringify([0, 1, 2, 3, 4, 5, 6]),
          doseAmount: d.doseAmount,
          isActive: true,
        },
      });
    }

    const stock = await prisma.stockItem.create({
      data: {
        familyGroupId,
        medicineId: med.id,
        quantity: d.startingStock,
        unit: d.doseUnit,
        reorderThresholdDays: d.reorderDays,
        expiryDate: d.expiryDate,
        pharmacy: d.pharmacy,
        lastRefillDate: startDate,
        lastRefillQty: d.startingStock,
      },
    });

    await prisma.stockLedger.create({
      data: {
        familyGroupId,
        stockItemId: stock.id,
        changeAmount: d.startingStock,
        balanceAfter: d.startingStock,
        source: 'refill',
        reason: 'Initial demo stock',
        createdBy: patientUserId,
      },
    });
  }

  // 1 historical pause period (12 to 10 days ago)
  const pStart = new Date();
  pStart.setUTCDate(pStart.getUTCDate() - 12);
  const pEnd = new Date();
  pEnd.setUTCDate(pEnd.getUTCDate() - 10);
  await prisma.pausePeriod.create({
    data: {
      familyGroupId,
      patientId,
      medicineId: null,
      startDate: pStart.toISOString().slice(0, 10),
      endDate: pEnd.toISOString().slice(0, 10),
      reason: 'Sample family travel pause',
      createdBy: patientUserId,
    },
  });

  console.log(`Seeded 3 sample medicines and 1 sample pause period.`);
}

async function main() {
  const env = getEnv();
  const prisma = getPrisma();

  const patientEmail = (process.env.SEED_PATIENT_EMAIL || 'patient@family.local').trim().toLowerCase();
  const envPatientPassword = process.env.SEED_PATIENT_PASSWORD?.trim();
  const envMemberPassword = process.env.SEED_MEMBER_PASSWORD?.trim();

  const existingPatient = await prisma.user.findUnique({
    where: { email: patientEmail },
    include: { familyGroup: { include: { patientProfile: true } } },
  });

  if (existingPatient) {
    console.log(`Seed already applied for ${patientEmail} (family group: ${existingPatient.familyGroupId}). Ensuring Phase 2 vitals seed.`);
    if (existingPatient.familyGroup.patientProfile) {
      await seedDemoVitals(
        prisma,
        existingPatient.familyGroupId,
        existingPatient.familyGroup.patientProfile.id,
        existingPatient.id,
      );
      await seedDemoMedicines(
        prisma,
        existingPatient.familyGroupId,
        existingPatient.familyGroup.patientProfile.id,
        existingPatient.id,
      );
    }
    return;
  }

  const patientPassword = envPatientPassword || generateTemporaryPassword(14);
  const memberPassword = envMemberPassword || generateTemporaryPassword(14);

  const patientHash = await hashPassword(patientPassword);
  const memberHash = await hashPassword(memberPassword);

  const result = await prisma.$transaction(async (tx) => {
    const group = await tx.familyGroup.create({
      data: {
        name: 'Demo Family Group',
        maxMembers: env.MAX_FAMILY_MEMBERS,
      },
    });

    const profile = await tx.patientProfile.create({
      data: {
        familyGroupId: group.id,
        name: 'Asha Rao',
        dob: '1958-04-12',
        bloodGroup: 'O+',
        allergies: 'None recorded',
        emergencyContact: 'Rohan Rao (Son) — set phone in Settings',
        doctorInfo: 'Dr. Meera Nair — General Physician',
        timezone: env.DEFAULT_TIMEZONE,
        bpThresholdsJson: JSON.stringify(DEFAULT_BP_THRESHOLDS),
        graceMinutes: env.DEFAULT_GRACE_MINUTES,
        correctionWindowDays: env.DEFAULT_CORRECTION_WINDOW_DAYS,
        defaultReorderDays: env.DEFAULT_REORDER_DAYS,
        criticalStockDays: env.DEFAULT_CRITICAL_STOCK_DAYS,
        expiryWarningDays: env.DEFAULT_EXPIRY_WARNING_DAYS,
        weeklyCountEnabled: true,
        weeklyCountDay: 0,
        weeklyCountTime: '10:00',
        monthlyReportEnabled: true,
        reportRetentionYears: null,
        preferredUnitsJson: JSON.stringify(DEFAULT_PREFERRED_UNITS),
      },
    });

    const accounts = [
      { email: patientEmail, name: 'Asha Rao', role: 'patient', passwordHash: patientHash },
      { email: 'caregiver1@family.local', name: 'Rohan Rao', role: 'caregiver', passwordHash: memberHash },
      { email: 'caregiver2@family.local', name: 'Priya Rao', role: 'caregiver', passwordHash: memberHash },
      { email: 'viewer@family.local', name: 'Vikram Rao', role: 'viewer', passwordHash: memberHash },
    ];

    let patientUserId = '';
    for (const acc of accounts) {
      const created = await tx.user.create({
        data: {
          familyGroupId: group.id,
          name: acc.name,
          email: acc.email,
          passwordHash: acc.passwordHash,
          role: acc.role,
          notificationPrefsJson: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
          isActive: true,
          mustChangePassword: true,
        },
      });
      if (acc.role === 'patient') patientUserId = created.id;
    }

    await tx.auditLog.create({
      data: {
        familyGroupId: group.id,
        action: 'seed_initialized',
        entity: 'FamilyGroup',
        entityId: group.id,
        detailsJson: JSON.stringify({ phase: 2, accounts: accounts.length }),
      },
    });

    return { groupId: group.id, patientId: profile.id, patientUserId, accounts };
  });

  await seedDemoVitals(prisma, result.groupId, result.patientId, result.patientUserId);
  await seedDemoMedicines(prisma, result.groupId, result.patientId, result.patientUserId);

  console.log('\n=== Demo Family Seed Created ===');
  console.log(`Family Group ID: ${result.groupId}`);
  console.log('All seeded accounts require a password change on first login.\n');
  console.log(`Patient (Admin):  ${patientEmail}`);
  if (!envPatientPassword) {
    console.log(`  One-time password: ${patientPassword}`);
  } else {
    console.log('  Password: (read from SEED_PATIENT_PASSWORD)');
  }
  console.log('Caregiver 1:      caregiver1@family.local');
  console.log('Caregiver 2:      caregiver2@family.local');
  console.log('Viewer:           viewer@family.local');
  if (!envMemberPassword) {
    console.log(`  Shared one-time password for family members: ${memberPassword}`);
  } else {
    console.log('  Password: (read from SEED_MEMBER_PASSWORD)');
  }
  console.log('\nSave these passwords now; they are never written to the repo or shown again.\n');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
