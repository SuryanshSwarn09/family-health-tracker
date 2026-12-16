const REDACTED_KEYS = new Set([
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'token',
  'tokenHash',
  'secret',
  'cookie',
  'authorization',
  'smtpPass',
  'notes',
  'allergies',
  'valuePrimary',
  'valueSecondary',
  'html',
  'text',
]);

function redact(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = REDACTED_KEYS.has(k) ? '[REDACTED]' : redact(v);
  }
  return out;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    const line = { level: 'info', ts: new Date().toISOString(), message, ...(meta ? { meta: redact(meta) } : {}) };
    console.log(JSON.stringify(line));
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    const line = { level: 'warn', ts: new Date().toISOString(), message, ...(meta ? { meta: redact(meta) } : {}) };
    console.warn(JSON.stringify(line));
  },
  error(message: string, meta?: Record<string, unknown>): void {
    const line = { level: 'error', ts: new Date().toISOString(), message, ...(meta ? { meta: redact(meta) } : {}) };
    console.error(JSON.stringify(line));
  },
};
