import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_NOTIFICATION_PREFS,
  safeJsonParse,
  type AuthUserDto,
  type NotificationPrefs,
  type Role,
  type TextSize,
} from '@fht/shared';
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME, getEnv } from '../config/env.js';
import { generateOpaqueToken, hashToken, safeEqualStrings } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { getPrisma } from '../lib/prisma.js';

export function buildCookieOptions(httpOnly: boolean, maxAgeMs: number) {
  const env = getEnv();
  return {
    httpOnly,
    sameSite: 'lax' as const,
    secure: env.COOKIE_SECURE,
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function setAuthCookies(res: Response, rawSessionToken: string, csrfToken: string): void {
  const maxAgeMs = getEnv().SESSION_TTL_HOURS * 60 * 60 * 1000;
  res.cookie(SESSION_COOKIE_NAME, rawSessionToken, buildCookieOptions(true, maxAgeMs));
  res.cookie(CSRF_COOKIE_NAME, csrfToken, buildCookieOptions(false, maxAgeMs));
}

export function clearAuthCookies(res: Response): void {
  const env = getEnv();
  res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure: env.COOKIE_SECURE, path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { httpOnly: false, sameSite: 'lax', secure: env.COOKIE_SECURE, path: '/' });
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  if (typeof existing === 'string' && existing.length >= 16) {
    return existing;
  }
  const token = generateOpaqueToken(24);
  res.cookie(CSRF_COOKIE_NAME, token, buildCookieOptions(false, 24 * 60 * 60 * 1000));
  return token;
}

export async function createSession(
  userId: string,
  res: Response,
): Promise<{ sessionId: string; csrfToken: string; expiresAt: Date }> {
  const prisma = getPrisma();
  const rawToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + getEnv().SESSION_TTL_HOURS * 60 * 60 * 1000);

  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(rawToken),
      csrfToken,
      expiresAt,
    },
  });

  setAuthCookies(res, rawToken, csrfToken);
  return { sessionId: session.id, csrfToken, expiresAt };
}

export async function mapAuthUser(userId: string): Promise<AuthUserDto | null> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      familyGroup: { include: { patientProfile: { select: { id: true } } } },
      _count: { select: { passkeys: true } },
    },
  });
  if (!user || !user.familyGroup.patientProfile) return null;
  return {
    id: user.id,
    familyGroupId: user.familyGroupId,
    familyName: user.familyGroup.name,
    maxFamilyMembers: user.familyGroup.maxMembers,
    patientId: user.familyGroup.patientProfile.id,
    name: user.name,
    email: user.email,
    role: user.role as Role,
    phone: user.phone,
    textSize: user.textSize as TextSize,
    notificationPrefs: safeJsonParse<NotificationPrefs>(user.notificationPrefsJson, DEFAULT_NOTIFICATION_PREFS),
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    passkeyCount: user._count.passkeys,
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== 'string' || rawToken.length < 16) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
    }

    const prisma = getPrisma();
    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            familyGroup: { include: { patientProfile: { select: { id: true } } } },
            _count: { select: { passkeys: true } },
          },
        },
      },
    });

    if (!session || session.expiresAt.getTime() <= Date.now() || !session.user.isActive) {
      if (session) {
        await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      }
      clearAuthCookies(res);
      throw new AppError(401, 'UNAUTHENTICATED', 'Session expired or invalid');
    }

    const patientProfile = session.user.familyGroup.patientProfile;
    if (!patientProfile) {
      throw new AppError(500, 'MISSING_PATIENT_PROFILE', 'Patient profile is missing for this family group');
    }

    req.auth = {
      sessionId: session.id,
      csrfToken: session.csrfToken,
      familyGroupId: session.user.familyGroupId,
      patientId: patientProfile.id,
      user: {
        id: session.user.id,
        familyGroupId: session.user.familyGroupId,
        familyName: session.user.familyGroup.name,
        maxFamilyMembers: session.user.familyGroup.maxMembers,
        patientId: patientProfile.id,
        name: session.user.name,
        email: session.user.email,
        role: session.user.role as Role,
        phone: session.user.phone,
        textSize: session.user.textSize as TextSize,
        notificationPrefs: safeJsonParse<NotificationPrefs>(
          session.user.notificationPrefsJson,
          DEFAULT_NOTIFICATION_PREFS,
        ),
        isActive: session.user.isActive,
        mustChangePassword: session.user.mustChangePassword,
        passkeyCount: session.user._count.passkeys,
      },
    };

    // Update lastSeenAt opportunistically without blocking request latency
    if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
      void prisma.session
        .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
        .catch(() => undefined);
    }

    next();
  } catch (err) {
    next(err);
  }
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }
  const headerToken = req.header('x-csrf-token');
  if (!headerToken) {
    next(new AppError(403, 'CSRF_INVALID', 'Missing CSRF token'));
    return;
  }

  if (req.auth) {
    if (!safeEqualStrings(headerToken, req.auth.csrfToken)) {
      next(new AppError(403, 'CSRF_INVALID', 'Invalid CSRF token'));
      return;
    }
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  if (typeof cookieToken !== 'string' || !safeEqualStrings(headerToken, cookieToken)) {
    next(new AppError(403, 'CSRF_INVALID', 'Invalid CSRF token'));
    return;
  }
  next();
}

export function requirePasswordChanged(req: Request, _res: Response, next: NextFunction): void {
  if (req.auth?.user.mustChangePassword) {
    next(new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Please change your temporary password before continuing.'));
    return;
  }
  next();
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.auth.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
      return;
    }
    next();
  };
}
