import {
  DEFAULT_BP_THRESHOLDS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PREFERRED_UNITS,
} from '@fht/shared';
import { getEnv } from '../src/config/env.js';
import { generateTemporaryPassword, hashPassword } from '../src/lib/crypto.js';
import { getPrisma, disconnectPrisma } from '../src/lib/prisma.js';

async function main() {
  const env = getEnv();
  const prisma = getPrisma();

  const patientEmail = (process.env.SEED_PATIENT_EMAIL || 'patient@family.local').trim().toLowerCase();
  const envPatientPassword = process.env.SEED_PATIENT_PASSWORD?.trim();
  const envMemberPassword = process.env.SEED_MEMBER_PASSWORD?.trim();

  const existingPatient = await prisma.user.findUnique({
    where: { email: patientEmail },
    include: { familyGroup: true },
  });

  if (existingPatient) {
    console.log(`Seed already applied for ${patientEmail} (family group: ${existingPatient.familyGroupId}). Skipping user creation.`);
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

    await tx.patientProfile.create({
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

    for (const acc of accounts) {
      await tx.user.create({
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
    }

    await tx.auditLog.create({
      data: {
        familyGroupId: group.id,
        action: 'seed_initialized',
        entity: 'FamilyGroup',
        entityId: group.id,
        detailsJson: JSON.stringify({ phase: 1, accounts: accounts.length }),
      },
    });

    return { groupId: group.id, accounts };
  });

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
