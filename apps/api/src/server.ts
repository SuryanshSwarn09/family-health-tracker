import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { logger } from './lib/logger.js';
import { disconnectPrisma } from './lib/prisma.js';

const env = getEnv();
const app = createApp();

const server = app.listen(env.API_PORT, () => {
  logger.info('Family Health Tracker API started', {
    port: env.API_PORT,
    env: env.NODE_ENV,
    databaseProvider: env.DATABASE_PROVIDER,
    emailMode: env.SMTP_HOST ? 'smtp' : env.EMAIL_DEV_OUTBOX ? 'dev_outbox' : 'disabled',
  });
});

function shutdown(signal: string) {
  logger.info('Shutting down API', { signal });
  server.close(() => {
    void disconnectPrisma().finally(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
