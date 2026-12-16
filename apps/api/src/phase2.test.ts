import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_BP_THRESHOLDS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PREFERRED_UNITS,
} from '@fht/shared';
import { createApp } from './app.js';
import { resetEnvCache } from './config/env.js';
import { hashPassword } from './lib/crypto.js';
import { disconnectPrisma, getPrisma } from './lib/prisma.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(__dirname, '..');
const testDbPath = path.join(apiDir, 'prisma', 'test-phase2.db');

async function loginAs(app: ReturnType<typeof createApp>, email: string, password: string) {
  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/v1/auth/csrf').expect(200);
  const loginRes = await agent
    .post('/api/v1/auth/login')
    .set('X-CSRF-Token', csrfRes.body.csrfToken)
    .send({ email, password })
    .expect(200);
  return { agent, csrf: loginRes.body.csrfToken as string, user: loginRes.body.user };
}

describe('Phase 2 API: Vitals CRUD, validation, AHA BP, unit conversion, RBAC, isolation & CSV', () => {
  let app: ReturnType<typeof createApp>;
  let password = 'TestPassword123';
  let bpTypeId = '';
  let sugarTypeId = '';
  let tempTypeId = '';
  let outsiderReadingId = '';

  beforeAll(async () => {
    for (const f of [testDbPath, `${testDbPath}-journal`, `${testDbPath}-shm`, `${testDbPath}-wal`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = `file:${testDbPath.replaceAll('\\', '/')}`;
    process.env.SESSION_SECRET = crypto.randomBytes(32).toString('base64');
    process.env.BCRYPT_ROUNDS = '6';
    resetEnvCache();

    execSync('npx --no-install prisma db push --schema=prisma/schema.prisma --skip-generate', {
      cwd: apiDir,
      stdio: 'pipe',
      env: process.env,
    });

    app = createApp();
    const prisma = getPrisma();
    const pwHash = await hashPassword(password);

    // Family A
    const gA = await prisma.familyGroup.create({ data: { name: 'Family A', maxMembers: 4 } });
    await prisma.patientProfile.create({
      data: {
        familyGroupId: gA.id,
        name: 'Patient A',
        bpThresholdsJson: JSON.stringify(DEFAULT_BP_THRESHOLDS),
        preferredUnitsJson: JSON.stringify(DEFAULT_PREFERRED_UNITS),
      },
    });
    for (const u of [
      { email: 'p@a.local', name: 'Patient A', role: 'patient' },
      { email: 'c1@a.local', name: 'Caregiver 1', role: 'caregiver' },
      { email: 'c2@a.local', name: 'Caregiver 2', role: 'caregiver' },
      { email: 'v@a.local', name: 'Viewer A', role: 'viewer' },
    ]) {
      await prisma.user.create({
        data: {
          familyGroupId: gA.id,
          ...u,
          passwordHash: pwHash,
          notificationPrefsJson: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
          mustChangePassword: false,
        },
      });
    }

    // Family B (outsider)
    const gB = await prisma.familyGroup.create({ data: { name: 'Family B', maxMembers: 4 } });
    const pB = await prisma.patientProfile.create({
      data: {
        familyGroupId: gB.id,
        name: 'Patient B',
        bpThresholdsJson: JSON.stringify(DEFAULT_BP_THRESHOLDS),
        preferredUnitsJson: JSON.stringify(DEFAULT_PREFERRED_UNITS),
      },
    });
    const uB = await prisma.user.create({
      data: {
        familyGroupId: gB.id,
        name: 'Patient B',
        email: 'p@b.local',
        passwordHash: pwHash,
        role: 'patient',
        notificationPrefsJson: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
        mustChangePassword: false,
      },
    });
    const vtB = await prisma.vitalType.create({
      data: {
        familyGroupId: gB.id,
        patientId: pB.id,
        key: 'blood_pressure',
        name: 'Blood pressure',
        unit: 'mmHg',
        minPlausible: 60,
        maxPlausible: 260,
        isBuiltin: true,
      },
    });
    const rB = await prisma.vitalReading.create({
      data: {
        familyGroupId: gB.id,
        patientId: pB.id,
        vitalTypeId: vtB.id,
        valuePrimary: 118,
        valueSecondary: 76,
        unit: 'mmHg',
        measuredAt: new Date(),
        recordedBy: uB.id,
      },
    });
    outsiderReadingId = rB.id;
  });

  afterAll(async () => {
    await disconnectPrisma();
    for (const f of [testDbPath, `${testDbPath}-journal`, `${testDbPath}-shm`, `${testDbPath}-wal`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('auto-creates 6 built-in vital types and limits custom types to Patient', async () => {
    const patient = await loginAs(app, 'p@a.local', password);
    const typesRes = await patient.agent.get('/api/v1/vitals/types').expect(200);
    expect(typesRes.body.types).toHaveLength(6);

    bpTypeId = typesRes.body.types.find((t: { key: string }) => t.key === 'blood_pressure').id;
    sugarTypeId = typesRes.body.types.find((t: { key: string }) => t.key === 'blood_sugar').id;
    tempTypeId = typesRes.body.types.find((t: { key: string }) => t.key === 'temperature').id;

    const caregiver = await loginAs(app, 'c1@a.local', password);
    await caregiver.agent
      .post('/api/v1/vitals/types')
      .set('X-CSRF-Token', caregiver.csrf)
      .send({ name: 'Peak Flow', unit: 'L/min', minPlausible: 50, maxPlausible: 900 })
      .expect(403);

    const custom = await patient.agent
      .post('/api/v1/vitals/types')
      .set('X-CSRF-Token', patient.csrf)
      .send({ name: 'Peak Flow', unit: 'L/min', minPlausible: 50, maxPlausible: 900, normalMin: 350, normalMax: 600 })
      .expect(201);
    expect(custom.body.type.isBuiltin).toBe(false);
  });

  it('validates plausible ranges with confirm flow and handles unit conversion', async () => {
    const patient = await loginAs(app, 'p@a.local', password);

    // 100 F is ~37.8 C (plausible!) — must NOT trigger out-of-range
    const tempOk = await patient.agent
      .post('/api/v1/vitals')
      .set('X-CSRF-Token', patient.csrf)
      .send({ vitalTypeId: tempTypeId, valuePrimary: 100, unit: 'F' })
      .expect(201);
    expect(tempOk.body.reading.unit).toBe('F');
    expect(tempOk.body.reading.displayUnit).toBe('°C');
    expect(tempOk.body.reading.displayValuePrimary).toBe(37.8);

    // Blood sugar entered in mmol/L displays converted mg/dL
    const sugarOk = await patient.agent
      .post('/api/v1/vitals')
      .set('X-CSRF-Token', patient.csrf)
      .send({ vitalTypeId: sugarTypeId, valuePrimary: 6.0, unit: 'mmol/L' })
      .expect(201);
    expect(sugarOk.body.reading.unit).toBe('mmol/L');
    expect(sugarOk.body.reading.displayValuePrimary).toBe(108.1);

    // Out-of-range systolic returns 422 without confirmation
    const warn = await patient.agent
      .post('/api/v1/vitals')
      .set('X-CSRF-Token', patient.csrf)
      .send({ vitalTypeId: bpTypeId, valuePrimary: 280, valueSecondary: 110, pulse: 80 })
      .expect(422);
    expect(warn.body.error.code).toBe('OUT_OF_RANGE_CONFIRM_REQUIRED');

    // Saves when confirmed and triggers BP crisis warning + critical alert
    const saved = await patient.agent
      .post('/api/v1/vitals')
      .set('X-CSRF-Token', patient.csrf)
      .send({
        vitalTypeId: bpTypeId,
        valuePrimary: 185,
        valueSecondary: 115,
        pulse: 92,
        context: 'resting',
        notes: '=HYPERLINK("bad")',
        confirmOutOfRange: true,
      })
      .expect(201);
    expect(saved.body.reading.bpClassification.category).toBe('crisis');
    expect(saved.body.bpCrisisWarning.emergencyNote).toContain('emergency');

    const prisma = getPrisma();
    const crisisAlert = await prisma.alert.findUnique({
      where: { dedupeKey: `bp_crisis:${saved.body.reading.id}` },
    });
    expect(crisisAlert?.severity).toBe('critical');
  });

  it('enforces Viewer read-only, author/Patient edit-delete, cross-family isolation, and CSV neutralization', async () => {
    const patient = await loginAs(app, 'p@a.local', password);
    const c1 = await loginAs(app, 'c1@a.local', password);
    const c2 = await loginAs(app, 'c2@a.local', password);
    const viewer = await loginAs(app, 'v@a.local', password);

    // Caregiver 1 adds reading
    const created = await c1.agent
      .post('/api/v1/vitals')
      .set('X-CSRF-Token', c1.csrf)
      .send({ vitalTypeId: bpTypeId, valuePrimary: 124, valueSecondary: 76, pulse: 70, context: 'morning' })
      .expect(201);
    const readingId = created.body.reading.id as string;
    expect(created.body.reading.bpClassification.category).toBe('elevated');

    // Viewer cannot create/edit/delete
    await viewer.agent
      .post('/api/v1/vitals')
      .set('X-CSRF-Token', viewer.csrf)
      .send({ vitalTypeId: bpTypeId, valuePrimary: 118, valueSecondary: 75 })
      .expect(403);
    await viewer.agent
      .patch(`/api/v1/vitals/${readingId}`)
      .set('X-CSRF-Token', viewer.csrf)
      .send({ notes: 'nope' })
      .expect(403);
    await viewer.agent
      .delete(`/api/v1/vitals/${readingId}`)
      .set('X-CSRF-Token', viewer.csrf)
      .expect(403);

    // Caregiver 2 cannot edit/delete Caregiver 1's reading
    await c2.agent
      .patch(`/api/v1/vitals/${readingId}`)
      .set('X-CSRF-Token', c2.csrf)
      .send({ valuePrimary: 120 })
      .expect(403);
    await c2.agent
      .delete(`/api/v1/vitals/${readingId}`)
      .set('X-CSRF-Token', c2.csrf)
      .expect(403);

    // Caregiver 1 (author) can edit own reading
    await c1.agent
      .patch(`/api/v1/vitals/${readingId}`)
      .set('X-CSRF-Token', c1.csrf)
      .send({ notes: 'updated by author' })
      .expect(200);

    // Cross-family isolation: Family A patient cannot read/edit/delete Family B reading
    await patient.agent
      .patch(`/api/v1/vitals/${outsiderReadingId}`)
      .set('X-CSRF-Token', patient.csrf)
      .send({ notes: 'hacked' })
      .expect(404);
    await patient.agent
      .delete(`/api/v1/vitals/${outsiderReadingId}`)
      .set('X-CSRF-Token', patient.csrf)
      .expect(404);

    // CSV export neutralizes spreadsheet formula injection and writes AuditLog
    const csvRes = await viewer.agent.get('/api/v1/vitals/export.csv').expect(200);
    expect(csvRes.text).toContain("'=HYPERLINK(");
    expect(csvRes.text).not.toContain('118,76'); // Family B reading never leaks!

    // Patient soft-deletes Caregiver 1's reading; disappears from list
    await patient.agent
      .delete(`/api/v1/vitals/${readingId}`)
      .set('X-CSRF-Token', patient.csrf)
      .expect(200);

    const afterDel = await viewer.agent.get('/api/v1/vitals?pageSize=50').expect(200);
    expect(afterDel.body.items.some((r: { id: string }) => r.id === readingId)).toBe(false);

    const audit = await patient.agent.get('/api/v1/audit?action=csv').expect(200);
    expect(audit.body.items.some((a: { action: string }) => a.action === 'vitals_exported_csv')).toBe(true);
  });
});
