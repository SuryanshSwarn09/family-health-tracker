import type { Prisma, PrismaClient } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface AuditEntryInput {
  familyGroupId: string;
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

export async function writeAuditLog(db: DbClient, entry: AuditEntryInput): Promise<void> {
  await db.auditLog.create({
    data: {
      familyGroupId: entry.familyGroupId,
      userId: entry.userId ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      detailsJson: JSON.stringify(entry.details ?? {}),
    },
  });
}
