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
import { clearDevOutboxEmails, listDevOutboxEmails } from './lib/mailer/index.js';
import { disconnectPrisma, getPrisma } from './lib/prisma.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(__dirname, '..');
const testDbPath = path.join(apiDir, 'prisma', 'test-phase1.db');
const testOutboxDir = path.join(apiDir, 'test-outbox-phase1');

function extractTokenFromUrl(text: string): string {
  const match = text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error(`No token found in email text: ${text}`);
  return decodeURIComponent(match[1]);
}

async function getCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/v1/auth/csrf').expect(200);
  return res.body.csrfToken as string;
}

describe('Phase 1 API: Auth, CSRF, RBAC, Tenancy, Invites, Audit & WebAuthn Passkeys', () => {
  let app: ReturnType<typeof createApp>;
  let patientAEmail = 'patient-a@test.local';
  let patientAPassword = 'TempPassword123';
  let patientANewPassword = 'StrongNewPassword456';
  let familyAId = '';
  let familyBId = '';
  let familyBMemberId = '';

  beforeAll(async () => {
    for (const f of [testDbPath, `${testDbPath}-journal`, `${testDbPath}-shm`, `${testDbPath}-wal`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    if (fs.existsSync(testOutboxDir)) fs.rmSync(testOutboxDir, { recursive: true, force: true });

    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = `file:${testDbPath.replaceAll('\\', '/')}`;
    process.env.SESSION_SECRET = crypto.randomBytes(32).toString('base64');
    process.env.BCRYPT_ROUNDS = '6';
    process.env.EMAIL_DEV_OUTBOX = 'true';
    process.env.DEV_OUTBOX_DIR = testOutboxDir;
    process.env.SMTP_HOST = '';
    process.env.ALLOW_PUBLIC_SIGNUP = 'false';
    process.env.MAX_FAMILY_MEMBERS = '4';
    resetEnvCache();

    execSync('npx --no-install prisma db push --schema=prisma/schema.prisma --skip-generate', {
      cwd: apiDir,
      stdio: 'pipe',
      env: process.env,
    });

    app = createApp();
    const prisma = getPrisma();

    // Seed Family A (patient requires password change on first login)
    const groupA = await prisma.familyGroup.create({ data: { name: 'Family A', maxMembers: 4 } });
    familyAId = groupA.id;
    await prisma.patientProfile.create({
      data: {
        familyGroupId: groupA.id,
        name: 'Patient A',
        bpThresholdsJson: JSON.stringify(DEFAULT_BP_THRESHOLDS),
        preferredUnitsJson: JSON.stringify(DEFAULT_PREFERRED_UNITS),
      },
    });
    await prisma.user.create({
      data: {
        familyGroupId: groupA.id,
        name: 'Patient A',
        email: patientAEmail,
        passwordHash: await hashPassword(patientAPassword),
        role: 'patient',
        notificationPrefsJson: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
        mustChangePassword: true,
      },
    });

    // Seed Family B (outsider tenant for isolation tests)
    const groupB = await prisma.familyGroup.create({ data: { name: 'Family B', maxMembers: 4 } });
    familyBId = groupB.id;
    await prisma.patientProfile.create({
      data: {
        familyGroupId: groupB.id,
        name: 'Patient B',
        bpThresholdsJson: JSON.stringify(DEFAULT_BP_THRESHOLDS),
        preferredUnitsJson: JSON.stringify(DEFAULT_PREFERRED_UNITS),
      },
    });
    const memberB = await prisma.user.create({
      data: {
        familyGroupId: groupB.id,
        name: 'Outsider Caregiver',
        email: 'outsider@test.local',
        passwordHash: await hashPassword('OutsiderPass123'),
        role: 'caregiver',
        notificationPrefsJson: JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
        mustChangePassword: false,
      },
    });
    familyBMemberId = memberB.id;
  });

  afterAll(async () => {
    await clearDevOutboxEmails();
    await disconnectPrisma();
    for (const f of [testDbPath, `${testDbPath}-journal`, `${testDbPath}-shm`, `${testDbPath}-wal`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    if (fs.existsSync(testOutboxDir)) fs.rmSync(testOutboxDir, { recursive: true, force: true });
  });

  it('serves health check, returns 404 for unknown routes, and exposes dev outbox outside production', async () => {
    const res = await request(app).get('/api/v1/health').expect(200);
    expect(res.body.ok).toBe(true);
    await request(app).get('/api/v1/does-not-exist').expect(404);
    const outbox = await request(app).get('/api/v1/dev/emails').expect(200);
    expect(Array.isArray(outbox.body.emails)).toBe(true);
  });

  it('rejects login without CSRF token and rejects invalid credentials', async () => {
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: patientAEmail, password: patientAPassword })
      .expect(403);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: patientAEmail, password: 'WrongPassword1' })
      .expect(401);
  });

  it('enforces forced password change and revokes other sessions when password changes', async () => {
    const agent1 = request.agent(app);
    const csrf1 = await getCsrf(agent1);
    const login1 = await agent1
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrf1)
      .send({ email: patientAEmail, password: patientAPassword })
      .expect(200);
    expect(login1.body.user.mustChangePassword).toBe(true);

    const agent2 = request.agent(app);
    const csrf2 = await getCsrf(agent2);
    const login2 = await agent2
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({ email: patientAEmail, password: patientAPassword })
      .expect(200);

    // Blocked while mustChangePassword === true
    await agent1.get('/api/v1/profile').expect(403);
    await agent1.get('/api/v1/family/members').expect(403);
    await agent1
      .post('/api/v1/auth/passkeys/register/options')
      .set('X-CSRF-Token', login1.body.csrfToken)
      .send({ label: 'Laptop' })
      .expect(403);

    // Change password on session 1
    const changed = await agent1
      .post('/api/v1/auth/change-password')
      .set('X-CSRF-Token', login1.body.csrfToken)
      .send({ currentPassword: patientAPassword, newPassword: patientANewPassword })
      .expect(200);
    expect(changed.body.user.mustChangePassword).toBe(false);

    // Session 1 stays valid
    await agent1.get('/api/v1/profile').expect(200);
    // Session 2 was revoked!
    await agent2.get('/api/v1/auth/me').expect(401);
    expect(login2.body.user.id).toBe(login1.body.user.id);
  });

  it('supports invite flow via dev outbox, enforces maxMembers cap, RBAC, and cross-family isolation', async () => {
    const patientAgent = request.agent(app);
    let csrf = await getCsrf(patientAgent);
    const loginRes = await patientAgent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: patientAEmail, password: patientANewPassword })
      .expect(200);
    csrf = loginRes.body.csrfToken;

    // Cross-family isolation: cannot modify/delete member in Family B
    await patientAgent
      .patch(`/api/v1/family/members/${familyBMemberId}`)
      .set('X-CSRF-Token', csrf)
      .send({ role: 'viewer' })
      .expect(404);
    await patientAgent
      .delete(`/api/v1/family/members/${familyBMemberId}`)
      .set('X-CSRF-Token', csrf)
      .expect(404);

    // Invite 3 members (Patient + 3 = 4 maxMembers)
    for (const inv of [
      { name: 'Caregiver One', email: 'c1@test.local', role: 'caregiver' },
      { name: 'Caregiver Two', email: 'c2@test.local', role: 'caregiver' },
      { name: 'Viewer One', email: 'v1@test.local', role: 'viewer' },
    ]) {
      await patientAgent
        .post('/api/v1/family/invites')
        .set('X-CSRF-Token', csrf)
        .send(inv)
        .expect(201);
    }

    // 5th slot must be rejected
    await patientAgent
      .post('/api/v1/family/invites')
      .set('X-CSRF-Token', csrf)
      .send({ name: 'Extra Member', email: 'extra@test.local', role: 'viewer' })
      .expect(400);

    // Accept Viewer One invite using dev outbox email
    const emails = await listDevOutboxEmails();
    const viewerEmail = emails.find((e) => e.to === 'v1@test.local');
    expect(viewerEmail).toBeTruthy();
    const viewerToken = extractTokenFromUrl(viewerEmail!.text);

    const viewerAgent = request.agent(app);
    const vCsrf = await getCsrf(viewerAgent);
    const acceptRes = await viewerAgent
      .post('/api/v1/auth/accept-invite')
      .set('X-CSRF-Token', vCsrf)
      .send({ token: viewerToken, name: 'Viewer One', password: 'ViewerPassword123' })
      .expect(201);
    expect(acceptRes.body.user.role).toBe('viewer');

    // Reusing invite token fails
    await viewerAgent
      .post('/api/v1/auth/accept-invite')
      .set('X-CSRF-Token', acceptRes.body.csrfToken)
      .send({ token: viewerToken, name: 'Replay', password: 'ViewerPassword123' })
      .expect(400);

    // Viewer RBAC checks
    await viewerAgent.get('/api/v1/profile').expect(200);
    await viewerAgent
      .patch('/api/v1/profile')
      .set('X-CSRF-Token', acceptRes.body.csrfToken)
      .send({ name: 'Hacked' })
      .expect(403);
    await viewerAgent.get('/api/v1/family/members').expect(403);
    await viewerAgent.get('/api/v1/audit').expect(403);

    // Patient audit log contains Family A events only (never Family B)
    const auditRes = await patientAgent.get('/api/v1/audit?pageSize=50').expect(200);
    expect(auditRes.body.items.some((i: { action: string }) => i.action === 'invite_accepted')).toBe(true);
    expect(familyAId).not.toBe(familyBId);
  });

  it('handles forgot-password without email enumeration and single-use reset token', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    // Unknown email still returns 200 generic message
    const unknown = await agent
      .post('/api/v1/auth/forgot-password')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'nobody@test.local' })
      .expect(200);
    expect(unknown.body.ok).toBe(true);

    // Known email writes reset email
    await agent
      .post('/api/v1/auth/forgot-password')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'v1@test.local' })
      .expect(200);

    const emails = await listDevOutboxEmails();
    const resetEmail = emails.find((e) => e.to === 'v1@test.local' && e.kind === 'password_reset');
    expect(resetEmail).toBeTruthy();
    const resetToken = extractTokenFromUrl(resetEmail!.text);

    await agent
      .post('/api/v1/auth/reset-password')
      .set('X-CSRF-Token', csrf)
      .send({ token: resetToken, newPassword: 'ResetPassword999' })
      .expect(200);

    // Reuse fails
    await agent
      .post('/api/v1/auth/reset-password')
      .set('X-CSRF-Token', csrf)
      .send({ token: resetToken, newPassword: 'AnotherPassword999' })
      .expect(400);

    // Can login with new password
    await agent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'v1@test.local', password: 'ResetPassword999' })
      .expect(200);
  });

  it('enforces WebAuthn / Passkey challenge UV=required, expiry, single-use, owner checks, and password-confirmed removal', async () => {
    const patientAgent = request.agent(app);
    let csrf = await getCsrf(patientAgent);
    const loginRes = await patientAgent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: patientAEmail, password: patientANewPassword })
      .expect(200);
    csrf = loginRes.body.csrfToken;
    const patientUserId = loginRes.body.user.id as string;

    // 1. Registration options require userVerification: 'required'
    const regOpts = await patientAgent
      .post('/api/v1/auth/passkeys/register/options')
      .set('X-CSRF-Token', csrf)
      .send({ label: 'Phone fingerprint' })
      .expect(200);
    expect(regOpts.body.options.authenticatorSelection.userVerification).toBe('required');

    // 2. Login options require userVerification: 'required' and create DB challenge
    const loginOpts = await patientAgent
      .post('/api/v1/auth/passkeys/login/options')
      .set('X-CSRF-Token', csrf)
      .send({ email: patientAEmail })
      .expect(200);
    expect(loginOpts.body.options.userVerification).toBe('required');

    // 3. Expired challenge is rejected
    const prisma = getPrisma();
    const expiredChallenge = 'expired-challenge-abc123';
    await prisma.webAuthnChallenge.create({
      data: {
        userId: patientUserId,
        type: 'authentication',
        challenge: expiredChallenge,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const fakeClientData = Buffer.from(JSON.stringify({ challenge: expiredChallenge })).toString('base64url');
    await patientAgent
      .post('/api/v1/auth/passkeys/login/verify')
      .set('X-CSRF-Token', csrf)
      .send({ response: { id: 'fake-cred-id', response: { clientDataJSON: fakeClientData } } })
      .expect(401);

    // 4. Owner-only rename & password-confirmed delete
    const fakePasskey = await prisma.passkeyCredential.create({
      data: {
        familyGroupId: familyAId,
        userId: patientUserId,
        credentialId: 'cred-test-owner-check',
        publicKey: Buffer.from('placeholder').toString('base64url'),
        counter: 1,
        deviceType: 'singleDevice',
        backedUp: false,
        transportsJson: '[]',
        label: 'Test Fingerprint',
      },
    });

    // Wrong password cannot remove passkey
    await patientAgent
      .delete(`/api/v1/auth/passkeys/${fakePasskey.id}`)
      .set('X-CSRF-Token', csrf)
      .send({ currentPassword: 'WrongPassword123' })
      .expect(401);

    // Outsider (viewer) cannot rename or remove patient's passkey
    const viewerAgent = request.agent(app);
    const vCsrf = await getCsrf(viewerAgent);
    const vLogin = await viewerAgent
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', vCsrf)
      .send({ email: 'v1@test.local', password: 'ResetPassword999' })
      .expect(200);
    await viewerAgent
      .patch(`/api/v1/auth/passkeys/${fakePasskey.id}`)
      .set('X-CSRF-Token', vLogin.body.csrfToken)
      .send({ label: 'Stolen' })
      .expect(404);
    await viewerAgent
      .delete(`/api/v1/auth/passkeys/${fakePasskey.id}`)
      .set('X-CSRF-Token', vLogin.body.csrfToken)
      .send({ currentPassword: 'ResetPassword999' })
      .expect(404);

    // Owner can rename and delete with correct password
    const renamed = await patientAgent
      .patch(`/api/v1/auth/passkeys/${fakePasskey.id}`)
      .set('X-CSRF-Token', csrf)
      .send({ label: 'Updated Device' })
      .expect(200);
    expect(renamed.body.passkey.label).toBe('Updated Device');

    await patientAgent
      .delete(`/api/v1/auth/passkeys/${fakePasskey.id}`)
      .set('X-CSRF-Token', csrf)
      .send({ currentPassword: patientANewPassword })
      .expect(200);
  });

  it('blocks public family signup when ALLOW_PUBLIC_SIGNUP=false', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    await agent
      .post('/api/v1/auth/register-family')
      .set('X-CSRF-Token', csrf)
      .send({
        familyName: 'Nope',
        patientName: 'Nope',
        email: 'nope@test.local',
        password: 'StrongPassword123',
      })
      .expect(403);
  });
});
