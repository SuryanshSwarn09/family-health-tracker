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
import { resetStorageDriverCache } from './lib/storage/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(__dirname, '..');
const testDbPath = path.join(apiDir, 'prisma', 'test-phase3.db');
const testStorageDir = path.join(apiDir, 'test-storage-phase3');

// Minimal valid 1x1 PNG bytes
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function loginAs(app: ReturnType<typeof createApp>, email: string, password: string) {
  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/v1/auth/csrf').expect(200);
  const loginRes = await agent
    .post('/api/v1/auth/login')
    .set('X-CSRF-Token', csrfRes.body.csrfToken)
    .send({ email, password })
    .expect(200);
  return { agent, csrf: loginRes.body.csrfToken as string };
}

describe('Phase 3 API: Medicines CRUD, atomic stock, encrypted photos, pauses & RBAC', () => {
  let app: ReturnType<typeof createApp>;
  const password = 'TestPassword123';
  let outsiderMedId = '';

  beforeAll(async () => {
    for (const f of [testDbPath, `${testDbPath}-journal`, `${testDbPath}-shm`, `${testDbPath}-wal`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });

    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = `file:${testDbPath.replaceAll('\\', '/')}`;
    process.env.SESSION_SECRET = crypto.randomBytes(32).toString('base64');
    process.env.REPORT_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = testStorageDir;
    process.env.BCRYPT_ROUNDS = '6';
    resetEnvCache();
    resetStorageDriverCache();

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
      { email: 'p@m.local', name: 'Patient A', role: 'patient' },
      { email: 'c@m.local', name: 'Caregiver A', role: 'caregiver' },
      { email: 'v@m.local', name: 'Viewer A', role: 'viewer' },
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

    // Family B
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
    const mB = await prisma.medicine.create({
      data: {
        familyGroupId: gB.id,
        patientId: pB.id,
        name: 'SecretMed',
        strength: '10 mg',
        form: 'tablet',
        doseAmount: 1,
        doseUnit: 'tablet',
        startDate: '2026-12-01',
        recordedBy: uB.id,
      },
    });
    outsiderMedId = mB.id;
  });

  afterAll(async () => {
    await disconnectPrisma();
    for (const f of [testDbPath, `${testDbPath}-journal`, `${testDbPath}-shm`, `${testDbPath}-wal`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('creates medicine + schedule entries + stock + initial ledger atomically and warns on duplicates', async () => {
    const caregiver = await loginAs(app, 'c@m.local', password);
    const created = await caregiver.agent
      .post('/api/v1/medicines')
      .set('X-CSRF-Token', caregiver.csrf)
      .send({
        name: 'Amlodipine',
        strength: '5 mg',
        form: 'tablet',
        doseAmount: 0.5,
        doseUnit: 'tablet',
        timing: 'after_food',
        timesOfDay: ['08:00', '20:00'],
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        startingStock: 30,
        reorderThresholdDays: 7,
        startDate: '2026-12-01',
      })
      .expect(201);

    const medId = created.body.medicine.id as string;
    expect(created.body.medicine.doseAmount).toBe(0.5);
    expect(created.body.medicine.schedules).toHaveLength(2);
    expect(created.body.medicine.stock.quantity).toBe(30);

    const prisma = getPrisma();
    const ledgers = await prisma.stockLedger.findMany({ where: { stockItemId: created.body.medicine.stock.id } });
    expect(ledgers).toHaveLength(1);
    expect(ledgers[0]?.source).toBe('refill');

    // Duplicate active medicine (case-insensitive) returns 409 warning
    const dup = await caregiver.agent
      .post('/api/v1/medicines')
      .set('X-CSRF-Token', caregiver.csrf)
      .send({
        name: 'amlodipine',
        strength: '5 MG',
        form: 'tablet',
        doseAmount: 1,
        doseUnit: 'tablet',
        timesOfDay: ['09:00'],
        daysOfWeek: [1, 2, 3, 4, 5],
        startingStock: 10,
        startDate: '2026-12-01',
      })
      .expect(409);
    expect(dup.body.error.code).toBe('DUPLICATE_MEDICINE_CONFIRM_REQUIRED');

    // Viewer cannot create/edit/stop/delete
    const viewer = await loginAs(app, 'v@m.local', password);
    await viewer.agent.get('/api/v1/medicines').expect(200);
    await viewer.agent
      .post(`/api/v1/medicines/${medId}/stop`)
      .set('X-CSRF-Token', viewer.csrf)
      .send({})
      .expect(403);
    await viewer.agent
      .delete(`/api/v1/medicines/${medId}`)
      .set('X-CSRF-Token', viewer.csrf)
      .expect(403);

    // Cross-family isolation
    await caregiver.agent.get(`/api/v1/medicines/${outsiderMedId}`).expect(404);
  });

  it('encrypts medicine photos at rest, enforces magic bytes, and blocks unauthenticated / cross-family reads', async () => {
    const patient = await loginAs(app, 'p@m.local', password);
    const listRes = await patient.agent.get('/api/v1/medicines').expect(200);
    const medId = listRes.body.medicines[0].id as string;

    // Fake file masquerading as JPG rejected
    await patient.agent
      .post(`/api/v1/medicines/${medId}/photo`)
      .set('X-CSRF-Token', patient.csrf)
      .attach('photo', Buffer.from('not really an image'), { filename: 'fake.jpg', contentType: 'image/jpeg' })
      .expect(400);

    // Valid PNG accepted and encrypted on disk
    await patient.agent
      .post(`/api/v1/medicines/${medId}/photo`)
      .set('X-CSRF-Token', patient.csrf)
      .attach('photo', VALID_PNG, { filename: 'pill.png', contentType: 'image/png' })
      .expect(200);

    const prisma = getPrisma();
    const row = await prisma.medicine.findUniqueOrThrow({ where: { id: medId } });
    const rawDiskBytes = fs.readFileSync(path.join(testStorageDir, row.photoStorageKey!));
    expect(rawDiskBytes.equals(VALID_PNG)).toBe(false);
    expect(rawDiskBytes.subarray(0, 4).toString('ascii')).toBe('FHT1');

    // Unauthenticated request denied
    await request(app).get(`/api/v1/medicines/${medId}/photo`).expect(401);

    // Cross-family request denied
    const outsider = await loginAs(app, 'p@b.local', password);
    await outsider.agent.get(`/api/v1/medicines/${medId}/photo`).expect(404);

    // Authorized member receives decrypted exact PNG bytes
    const fetched = await patient.agent.get(`/api/v1/medicines/${medId}/photo`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(fetched.headers['content-type']).toBe('image/png');
    expect(fetched.headers['x-content-type-options']).toBe('nosniff');
    expect((fetched.body as Buffer).equals(VALID_PNG)).toBe(true);
  });

  it('supports pause periods (all/single), stop keeping history, and soft delete', async () => {
    const patient = await loginAs(app, 'p@m.local', password);
    const listRes = await patient.agent.get('/api/v1/medicines').expect(200);
    const medId = listRes.body.medicines[0].id as string;

    const pauseRes = await patient.agent
      .post('/api/v1/pauses')
      .set('X-CSRF-Token', patient.csrf)
      .send({ medicineId: null, startDate: '2026-12-20', endDate: '2026-12-22', reason: 'Travel' })
      .expect(201);
    expect(pauseRes.body.pause.medicineId).toBeNull();

    // Viewer cannot create/cancel pause
    const viewer = await loginAs(app, 'v@m.local', password);
    await viewer.agent
      .delete(`/api/v1/pauses/${pauseRes.body.pause.id}`)
      .set('X-CSRF-Token', viewer.csrf)
      .expect(403);

    await patient.agent
      .delete(`/api/v1/pauses/${pauseRes.body.pause.id}`)
      .set('X-CSRF-Token', patient.csrf)
      .expect(200);

    // Stop preserves medicine with status stopped
    const stopped = await patient.agent
      .post(`/api/v1/medicines/${medId}/stop`)
      .set('X-CSRF-Token', patient.csrf)
      .send({ reason: 'Completed course' })
      .expect(200);
    expect(stopped.body.medicine.status).toBe('stopped');

    // Soft delete hides from active list
    await patient.agent
      .delete(`/api/v1/medicines/${medId}`)
      .set('X-CSRF-Token', patient.csrf)
      .expect(200);
    const after = await patient.agent.get('/api/v1/medicines').expect(200);
    expect(after.body.medicines.some((m: { id: string }) => m.id === medId)).toBe(false);
  });
});
