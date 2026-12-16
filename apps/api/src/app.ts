import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { generalApiRateLimiter } from './middleware/rateLimit.js';
import { auditRouter } from './modules/audit/routes.js';
import { authRouter } from './modules/auth/routes.js';
import { devRouter } from './modules/dev/routes.js';
import { familyRouter } from './modules/family/routes.js';
import { medicinesRouter, pausesRouter } from './modules/medicines/routes.js';
import { profileRouter } from './modules/profile/routes.js';
import { vitalsRouter } from './modules/vitals/routes.js';

export function createApp() {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );

  app.use(
    cors({
      origin: env.APP_URL,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/v1/health', (_req, res) => {
    res.json({ ok: true, service: 'family-health-tracker-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/v1', generalApiRateLimiter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/family', familyRouter);
  app.use('/api/v1/vitals', vitalsRouter);
  app.use('/api/v1/medicines', medicinesRouter);
  app.use('/api/v1/pauses', pausesRouter);
  app.use('/api/v1', profileRouter);
  app.use('/api/v1/audit', auditRouter);

  if (env.NODE_ENV !== 'production' && env.EMAIL_DEV_OUTBOX) {
    app.use('/api/v1/dev', devRouter);
  }

  app.use('/api/v1/*', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
  });

  app.use(errorHandler);
  return app;
}
