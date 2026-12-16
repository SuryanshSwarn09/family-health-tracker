import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { getEnv } from '../../config/env.js';
import { logger } from '../logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  kind?: 'invite' | 'password_reset' | 'alert' | 'report' | 'general';
}

export interface EmailSendResult {
  status: 'sent' | 'failed';
  messageId?: string;
  transport: 'smtp' | 'dev_outbox' | 'none';
  error?: string;
}

export interface DevOutboxItem {
  id: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  kind: string;
  sentAt: string;
}

export async function sendEmail(msg: EmailMessage): Promise<EmailSendResult> {
  const env = getEnv();

  if (env.SMTP_HOST) {
    try {
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      });
      const info = await transporter.sendMail({
        from: env.SMTP_FROM,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      logger.info('Email sent via SMTP', { to: msg.to, subject: msg.subject, kind: msg.kind ?? 'general' });
      return { status: 'sent', messageId: info.messageId, transport: 'smtp' };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown SMTP error';
      logger.error('SMTP email send failed', { to: msg.to, subject: msg.subject, error: errorMessage });
      return { status: 'failed', transport: 'smtp', error: errorMessage };
    }
  }

  if (env.NODE_ENV !== 'production' && env.EMAIL_DEV_OUTBOX) {
    const id = crypto.randomUUID();
    const record: DevOutboxItem = {
      id,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      kind: msg.kind ?? 'general',
      sentAt: new Date().toISOString(),
    };
    await fs.mkdir(env.DEV_OUTBOX_DIR, { recursive: true });
    await fs.writeFile(path.join(env.DEV_OUTBOX_DIR, `${Date.now()}-${id}.json`), JSON.stringify(record, null, 2), 'utf8');
    logger.info('Email captured in dev outbox', { id, to: msg.to, subject: msg.subject, kind: record.kind });
    return { status: 'sent', messageId: id, transport: 'dev_outbox' };
  }

  logger.warn('Email skipped because SMTP is not configured', { to: msg.to, subject: msg.subject });
  return { status: 'failed', transport: 'none', error: 'SMTP not configured' };
}

export async function listDevOutboxEmails(): Promise<DevOutboxItem[]> {
  const env = getEnv();
  if (env.NODE_ENV === 'production' || !env.EMAIL_DEV_OUTBOX) {
    return [];
  }
  try {
    const files = await fs.readdir(env.DEV_OUTBOX_DIR);
    const jsonFiles = files.filter((f) => f.endsWith('.json')).sort().reverse().slice(0, 50);
    const items: DevOutboxItem[] = [];
    for (const file of jsonFiles) {
      const raw = await fs.readFile(path.join(env.DEV_OUTBOX_DIR, file), 'utf8');
      items.push(JSON.parse(raw) as DevOutboxItem);
    }
    return items;
  } catch {
    return [];
  }
}

export async function clearDevOutboxEmails(): Promise<void> {
  const env = getEnv();
  if (env.NODE_ENV === 'production') return;
  try {
    await fs.rm(env.DEV_OUTBOX_DIR, { recursive: true, force: true });
  } catch {
    // ignore
  }
}
