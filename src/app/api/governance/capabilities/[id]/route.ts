import { and, eq, isNull } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { auditLogV2, capabilityGrantsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (auth.session!.userType !== 'owner' && auth.session!.userType !== 'system') {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_GOVERNANCE_FORBIDDEN' }, { status: 403 });
  }

  const { id } = await context.params;
  const now = new Date().toISOString();
  const result = await db.transaction(async (tx) => {
    const [grant] = await tx.update(capabilityGrantsV2)
      .set({ revokedAt: now, updatedAt: now })
      .where(and(eq(capabilityGrantsV2.id, id), isNull(capabilityGrantsV2.revokedAt)))
      .returning();
    if (!grant) return null;

    await tx.insert(auditLogV2).values({
      id: generateId('audit'),
      actor: auth.session!.userId,
      action: 'capability_revoked',
      target: id,
      details: JSON.stringify({ agentId: grant.agentId, capability: grant.capability, resourceScope: grant.resourceScope }),
      createdAt: now,
    });
    return grant;
  });

  if (!result) return NextResponse.json({ ok: false, error: 'CAPABILITY_GRANT_NOT_FOUND_OR_REVOKED' }, { status: 404 });
  return NextResponse.json({ ok: true, grant: result });
}
