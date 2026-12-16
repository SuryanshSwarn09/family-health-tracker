import rateLimit from 'express-rate-limit';

function makeLimiter(windowMs: number, max: number, message: string) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true',
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      });
    },
  });
}

export const authRateLimiter = makeLimiter(
  15 * 60 * 1000,
  20,
  'Too many login or verification attempts. Please wait a few minutes and try again.',
);

export const tokenActionRateLimiter = makeLimiter(
  15 * 60 * 1000,
  10,
  'Too many requests. Please wait a few minutes and try again.',
);

export const generalApiRateLimiter = makeLimiter(
  60 * 1000,
  240,
  'Too many requests. Please slow down briefly.',
);
