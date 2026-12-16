import { Router } from 'express';
import { getEnv } from '../../config/env.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { listDevOutboxEmails } from '../../lib/mailer/index.js';

export const devRouter = Router();

devRouter.get(
  '/emails',
  asyncHandler(async (_req, res) => {
    const env = getEnv();
    if (env.NODE_ENV === 'production' || !env.EMAIL_DEV_OUTBOX) {
      throw new AppError(404, 'NOT_FOUND', 'Not found.');
    }
    const emails = await listDevOutboxEmails();
    res.json({ emails });
  }),
);
