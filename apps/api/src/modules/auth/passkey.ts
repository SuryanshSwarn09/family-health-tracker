import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { safeJsonParse, type PasskeyDto } from '@fht/shared';
import { getEnv } from '../../config/env.js';
import { writeAuditLog } from '../../lib/audit.js';
import { verifyPassword } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { getPrisma } from '../../lib/prisma.js';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

async function cleanupExpiredChallenges(): Promise<void> {
  const prisma = getPrisma();
  await prisma.webAuthnChallenge
    .deleteMany({ where: { expiresAt: { lt: new Date() } } })
    .catch(() => undefined);
}

function parseTransports(raw: string): AuthenticatorTransportFuture[] {
  return safeJsonParse<AuthenticatorTransportFuture[]>(raw, []);
}

export async function createPasskeyRegistrationOptions(user: {
  id: string;
  email: string;
  name: string;
  mustChangePassword: boolean;
}) {
  if (user.mustChangePassword) {
    throw new AppError(
      403,
      'PASSWORD_CHANGE_REQUIRED',
      'Change your temporary password before adding a fingerprint or passkey.',
    );
  }

  await cleanupExpiredChallenges();
  const prisma = getPrisma();
  const env = getEnv();

  const existing = await prisma.passkeyCredential.findMany({
    where: { userId: user.id },
    select: { credentialId: true, transportsJson: true },
  });

  const options = await generateRegistrationOptions({
    rpName: env.WEBAUTHN_RP_NAME,
    rpID: env.WEBAUTHN_RP_ID,
    userName: user.email,
    userDisplayName: user.name,
    userID: new Uint8Array(Buffer.from(user.id, 'utf8')),
    attestationType: 'none',
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'required',
    },
    excludeCredentials: existing.map((cred) => ({
      id: cred.credentialId,
      transports: parseTransports(cred.transportsJson),
    })),
  });

  await prisma.webAuthnChallenge.create({
    data: {
      userId: user.id,
      type: 'registration',
      challenge: options.challenge,
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
    },
  });

  return options;
}

export async function verifyAndSavePasskeyRegistration(params: {
  userId: string;
  familyGroupId: string;
  mustChangePassword: boolean;
  label: string;
  response: Record<string, unknown>;
}): Promise<PasskeyDto> {
  if (params.mustChangePassword) {
    throw new AppError(
      403,
      'PASSWORD_CHANGE_REQUIRED',
      'Change your temporary password before adding a fingerprint or passkey.',
    );
  }

  const prisma = getPrisma();
  const env = getEnv();

  const clientDataRaw =
    typeof (params.response as { response?: { clientDataJSON?: unknown } }).response?.clientDataJSON === 'string'
      ? (params.response as { response: { clientDataJSON: string } }).response.clientDataJSON
      : null;

  let extractedChallenge: string | null = null;
  if (clientDataRaw) {
    try {
      const decoded = JSON.parse(Buffer.from(clientDataRaw, 'base64url').toString('utf8')) as { challenge?: string };
      extractedChallenge = typeof decoded.challenge === 'string' ? decoded.challenge : null;
    } catch {
      extractedChallenge = null;
    }
  }

  if (!extractedChallenge) {
    throw new AppError(400, 'WEBAUTHN_INVALID', 'Invalid passkey registration payload.');
  }

  const challengeRow = await prisma.webAuthnChallenge.findUnique({
    where: { challenge: extractedChallenge },
  });

  if (
    !challengeRow ||
    challengeRow.type !== 'registration' ||
    challengeRow.userId !== params.userId ||
    challengeRow.expiresAt.getTime() <= Date.now()
  ) {
    throw new AppError(400, 'CHALLENGE_EXPIRED', 'Registration challenge is invalid or expired. Please try again.');
  }

  // Consume challenge atomically so replay is impossible
  const consumed = await prisma.webAuthnChallenge.deleteMany({
    where: { id: challengeRow.id, expiresAt: { gt: new Date() } },
  });
  if (consumed.count !== 1) {
    throw new AppError(400, 'CHALLENGE_USED', 'Registration challenge has already been used.');
  }

  const verification = await verifyRegistrationResponse({
    response: params.response as unknown as RegistrationResponseJSON,
    expectedChallenge: challengeRow.challenge,
    expectedOrigin: env.webAuthnOrigins,
    expectedRPID: env.WEBAUTHN_RP_ID,
    requireUserVerification: true,
  });

  if (!verification.verified || !verification.registrationInfo) {
    throw new AppError(400, 'WEBAUTHN_VERIFY_FAILED', 'Passkey verification failed.');
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;

  const created = await prisma.passkeyCredential.create({
    data: {
      familyGroupId: params.familyGroupId,
      userId: params.userId,
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      transportsJson: JSON.stringify(credential.transports ?? []),
      label: params.label.trim() || 'Passkey',
    },
  });

  await writeAuditLog(prisma, {
    familyGroupId: params.familyGroupId,
    userId: params.userId,
    action: 'passkey_registered',
    entity: 'PasskeyCredential',
    entityId: created.id,
    details: { label: created.label, deviceType: created.deviceType },
  });

  return {
    id: created.id,
    label: created.label,
    deviceType: created.deviceType,
    backedUp: created.backedUp,
    createdAt: created.createdAt.toISOString(),
    lastUsedAt: created.lastUsedAt?.toISOString() ?? null,
  };
}

export async function createPasskeyLoginOptions(email?: string) {
  await cleanupExpiredChallenges();
  const prisma = getPrisma();
  const env = getEnv();

  let userId: string | null = null;
  let allowCredentials: { id: string; transports?: AuthenticatorTransportFuture[] }[] | undefined;

  if (email && email.trim().length > 0) {
    const user = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      include: { passkeys: true },
    });
    if (user && user.isActive) {
      userId = user.id;
      allowCredentials = user.passkeys.map((cred) => ({
        id: cred.credentialId,
        transports: parseTransports(cred.transportsJson),
      }));
    } else {
      // Avoid enumerating whether an email exists; return an empty allowCredentials challenge
      allowCredentials = [];
    }
  }

  const options = await generateAuthenticationOptions({
    rpID: env.WEBAUTHN_RP_ID,
    userVerification: 'required',
    ...(allowCredentials !== undefined ? { allowCredentials } : {}),
  });

  const stored = await prisma.webAuthnChallenge.create({
    data: {
      userId,
      type: 'authentication',
      challenge: options.challenge,
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
    },
  });

  return { challengeId: stored.id, options };
}

export async function verifyPasskeyLogin(params: {
  challengeId?: string;
  response: Record<string, unknown>;
}): Promise<{ userId: string; familyGroupId: string; passkeyId: string }> {
  const prisma = getPrisma();
  const env = getEnv();

  const rawCredentialId = (params.response as { id?: unknown }).id;
  if (typeof rawCredentialId !== 'string' || rawCredentialId.length < 4) {
    throw new AppError(400, 'WEBAUTHN_INVALID', 'Invalid passkey login payload.');
  }

  const clientDataRaw =
    typeof (params.response as { response?: { clientDataJSON?: unknown } }).response?.clientDataJSON === 'string'
      ? (params.response as { response: { clientDataJSON: string } }).response.clientDataJSON
      : null;

  let extractedChallenge: string | null = null;
  if (clientDataRaw) {
    try {
      const decoded = JSON.parse(Buffer.from(clientDataRaw, 'base64url').toString('utf8')) as { challenge?: string };
      extractedChallenge = typeof decoded.challenge === 'string' ? decoded.challenge : null;
    } catch {
      extractedChallenge = null;
    }
  }

  if (!extractedChallenge) {
    throw new AppError(400, 'WEBAUTHN_INVALID', 'Missing WebAuthn challenge.');
  }

  const challengeRow = await prisma.webAuthnChallenge.findUnique({
    where: { challenge: extractedChallenge },
  });

  if (
    !challengeRow ||
    challengeRow.type !== 'authentication' ||
    (params.challengeId && challengeRow.id !== params.challengeId) ||
    challengeRow.expiresAt.getTime() <= Date.now()
  ) {
    throw new AppError(401, 'CHALLENGE_EXPIRED', 'Passkey challenge is invalid or expired. Please try again.');
  }

  // Consume atomically so replay fails
  const consumed = await prisma.webAuthnChallenge.deleteMany({
    where: { id: challengeRow.id, expiresAt: { gt: new Date() } },
  });
  if (consumed.count !== 1) {
    throw new AppError(401, 'CHALLENGE_USED', 'Passkey challenge has already been used.');
  }

  const cred = await prisma.passkeyCredential.findUnique({
    where: { credentialId: rawCredentialId },
    include: { user: true },
  });

  if (!cred || !cred.user.isActive) {
    throw new AppError(401, 'WEBAUTHN_FAILED', 'Passkey is not recognized or account is inactive.');
  }

  if (challengeRow.userId && challengeRow.userId !== cred.userId) {
    throw new AppError(401, 'WEBAUTHN_FAILED', 'Passkey does not match the requested account.');
  }

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: params.response as unknown as AuthenticationResponseJSON,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin: env.webAuthnOrigins,
      expectedRPID: env.WEBAUTHN_RP_ID,
      requireUserVerification: true,
      credential: {
        id: cred.credentialId,
        publicKey: new Uint8Array(Buffer.from(cred.publicKey, 'base64url')),
        counter: cred.counter,
        transports: parseTransports(cred.transportsJson),
      },
    });
  } catch {
    throw new AppError(401, 'WEBAUTHN_VERIFY_FAILED', 'Passkey verification failed.');
  }

  if (!verification.verified) {
    throw new AppError(401, 'WEBAUTHN_VERIFY_FAILED', 'Passkey verification failed.');
  }

  const newCounter = verification.authenticationInfo.newCounter;
  if (cred.counter > 0 && newCounter <= cred.counter) {
    await writeAuditLog(prisma, {
      familyGroupId: cred.familyGroupId,
      userId: cred.userId,
      action: 'passkey_counter_anomaly',
      entity: 'PasskeyCredential',
      entityId: cred.id,
      details: { previousCounter: cred.counter, receivedCounter: newCounter },
    });
    throw new AppError(401, 'WEBAUTHN_REPLAY_DETECTED', 'Passkey security check failed. Please sign in with your password.');
  }

  await prisma.passkeyCredential.update({
    where: { id: cred.id },
    data: {
      counter: newCounter,
      lastUsedAt: new Date(),
    },
  });

  await writeAuditLog(prisma, {
    familyGroupId: cred.familyGroupId,
    userId: cred.userId,
    action: 'login_passkey',
    entity: 'User',
    entityId: cred.userId,
    details: { passkeyId: cred.id, label: cred.label },
  });

  return { userId: cred.userId, familyGroupId: cred.familyGroupId, passkeyId: cred.id };
}

export async function listUserPasskeys(userId: string): Promise<PasskeyDto[]> {
  const prisma = getPrisma();
  const rows = await prisma.passkeyCredential.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      label: true,
      deviceType: true,
      backedUp: true,
      createdAt: true,
      lastUsedAt: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    deviceType: r.deviceType,
    backedUp: r.backedUp,
    createdAt: r.createdAt.toISOString(),
    lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function renameUserPasskey(params: {
  id: string;
  userId: string;
  familyGroupId: string;
  label: string;
}): Promise<PasskeyDto> {
  const prisma = getPrisma();
  const existing = await prisma.passkeyCredential.findFirst({
    where: { id: params.id, userId: params.userId, familyGroupId: params.familyGroupId },
  });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Passkey not found.');
  }
  const updated = await prisma.passkeyCredential.update({
    where: { id: existing.id },
    data: { label: params.label.trim() },
  });
  await writeAuditLog(prisma, {
    familyGroupId: params.familyGroupId,
    userId: params.userId,
    action: 'passkey_renamed',
    entity: 'PasskeyCredential',
    entityId: updated.id,
    details: { label: updated.label },
  });
  return {
    id: updated.id,
    label: updated.label,
    deviceType: updated.deviceType,
    backedUp: updated.backedUp,
    createdAt: updated.createdAt.toISOString(),
    lastUsedAt: updated.lastUsedAt?.toISOString() ?? null,
  };
}

export async function deleteUserPasskey(params: {
  id: string;
  userId: string;
  familyGroupId: string;
  currentPassword: string;
}): Promise<void> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'User not found.');
  const passwordOk = await verifyPassword(params.currentPassword, user.passwordHash);
  if (!passwordOk) {
    throw new AppError(401, 'INVALID_PASSWORD', 'Current password is incorrect.');
  }
  const existing = await prisma.passkeyCredential.findFirst({
    where: { id: params.id, userId: params.userId, familyGroupId: params.familyGroupId },
  });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Passkey not found.');
  }
  await prisma.passkeyCredential.delete({ where: { id: existing.id } });
  await writeAuditLog(prisma, {
    familyGroupId: params.familyGroupId,
    userId: params.userId,
    action: 'passkey_removed',
    entity: 'PasskeyCredential',
    entityId: existing.id,
    details: { label: existing.label },
  });
}
