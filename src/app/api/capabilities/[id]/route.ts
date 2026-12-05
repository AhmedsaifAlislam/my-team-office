import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { auditLogV2, capabilityGrantsV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { generateId } from '@/lib/utils';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_SETTINGS);
  if (!auth.authorized) return auth.response!;
  if (auth.session?.userType !== 'owner') {
    return NextResponse.json({ ok: false, error: 'OWNER_ONLY' }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const now = new Date().toISOString();
    const grant = await db.transaction(async (tx) => {
      const [revoked] = await tx.update(capabilityGrantsV2).set({
        status: 'revoked',
        revokedAt: now,
        updatedAt: now,
      }).where(and(eq(capabilityGrantsV2.id, id), eq(capabilityGrantsV2.status, 'active'))).returning();
      if (!revoked) return null;
      await tx.insert(auditLogV2).values({
        id: generateId('audit'),
        actor: auth.session!.userId,
        action: 'capability_grant_revoked',
        target: id,
        details: JSON.stringify({ agentId: revoked.agentId, capability: revoked.capability, resource: revoked.resource }),
        createdAt: now,
      });
      return revoked;
    });
    if (!grant) return NextResponse.json({ ok: false, error: 'ACTIVE_GRANT_NOT_FOUND' }, { status: 404 });
    return NextResponse.json({ ok: true, grant });
  } catch {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_REVOKE_FAILED' }, { status: 500 });
  }
}
