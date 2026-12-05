import { and, asc, eq, gt, isNull, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { auditLogV2, capabilityGrantsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';

export const CAPABILITY_MANIFEST = {
  'bridge.erp.inject': {
    risk: 'high',
    description: 'إرسال طلب معتمد إلى بوابة ERP لتنفيذ الحقن',
    resourcePrefix: 'order:',
    taskScoped: false,
    resourceType: 'order',
  },
  'bridge.maintenance.analyze': {
    risk: 'medium',
    description: 'إرسال مرفقات طلب إلى خدمة تحليل الصيانة الخارجية',
    resourcePrefix: 'order:',
    taskScoped: false,
    resourceType: 'order',
  },
  'bridge.jobs.read': {
    risk: 'medium',
    description: 'قراءة مهام Bridge المسموح بها',
    resourcePrefix: 'bridge.jobs/',
    taskScoped: false,
    resourceType: 'bridge_job',
  },
  'bridge.jobs.write': {
    risk: 'high',
    description: 'استلام وإكمال مهام Bridge المسموح بها',
    resourcePrefix: 'bridge.jobs/',
    taskScoped: false,
    resourceType: 'bridge_job',
  },
} as const;

export type CapabilityName = keyof typeof CAPABILITY_MANIFEST;

export function isCapabilityName(value: unknown): value is CapabilityName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CAPABILITY_MANIFEST, value);
}

export async function hasActiveCapabilityGrant(input: {
  agentId: string;
  capability: CapabilityName;
  resource: string;
  taskId?: string | null;
}): Promise<boolean> {
  const now = new Date().toISOString();
  const conditions = [
    eq(capabilityGrantsV2.agentId, input.agentId),
    eq(capabilityGrantsV2.capability, input.capability),
    eq(capabilityGrantsV2.resource, input.resource),
    eq(capabilityGrantsV2.status, 'active'),
    isNull(capabilityGrantsV2.revokedAt),
    lte(capabilityGrantsV2.startsAt, now),
    gt(capabilityGrantsV2.expiresAt, now),
    sql`${capabilityGrantsV2.usedCount} < ${capabilityGrantsV2.maxUses}`,
  ];
  conditions.push(input.taskId
    ? eq(capabilityGrantsV2.taskId, input.taskId)
    : isNull(capabilityGrantsV2.taskId));
  const [grant] = await db.select({ id: capabilityGrantsV2.id }).from(capabilityGrantsV2)
    .where(and(...conditions)).limit(1);
  return Boolean(grant);
}

export async function consumeCapabilityGrant(input: {
  agentId: string;
  capability: CapabilityName;
  resource: string;
  taskId?: string | null;
  actor: string;
}): Promise<boolean> {
  const now = new Date().toISOString();

  return db.transaction(async (tx) => {
    const conditions = [
      eq(capabilityGrantsV2.agentId, input.agentId),
      eq(capabilityGrantsV2.capability, input.capability),
      eq(capabilityGrantsV2.resource, input.resource),
      eq(capabilityGrantsV2.status, 'active'),
      isNull(capabilityGrantsV2.revokedAt),
      lte(capabilityGrantsV2.startsAt, now),
      gt(capabilityGrantsV2.expiresAt, now),
      sql`${capabilityGrantsV2.usedCount} < ${capabilityGrantsV2.maxUses}`,
    ];
    conditions.push(input.taskId
      ? eq(capabilityGrantsV2.taskId, input.taskId)
      : isNull(capabilityGrantsV2.taskId));

    const [candidate] = await tx.select().from(capabilityGrantsV2)
      .where(and(...conditions))
      .orderBy(asc(capabilityGrantsV2.expiresAt))
      .limit(1);
    if (!candidate) return false;

    const [grant] = await tx.update(capabilityGrantsV2).set({
      usedCount: sql`${capabilityGrantsV2.usedCount} + 1`,
      updatedAt: now,
    }).where(and(
      eq(capabilityGrantsV2.id, candidate.id),
      eq(capabilityGrantsV2.status, 'active'),
      isNull(capabilityGrantsV2.revokedAt),
      lte(capabilityGrantsV2.startsAt, now),
      gt(capabilityGrantsV2.expiresAt, now),
      sql`${capabilityGrantsV2.usedCount} < ${capabilityGrantsV2.maxUses}`,
    )).returning();

    if (!grant) return false;

    await tx.insert(auditLogV2).values({
      id: generateId('audit'),
      actor: input.actor,
      action: 'capability_grant_consumed',
      target: grant.id,
      details: JSON.stringify({
        agentId: input.agentId,
        capability: input.capability,
        resource: input.resource,
        taskId: input.taskId ?? null,
        usedCount: grant.usedCount,
        maxUses: grant.maxUses,
      }),
      createdAt: now,
    });
    return true;
  });
}
