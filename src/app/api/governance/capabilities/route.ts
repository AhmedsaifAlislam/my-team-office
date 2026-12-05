import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { agents, auditLogV2, capabilityGrantsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { AGENT_CAPABILITIES, isAgentCapability } from '@/lib/governance/capabilities';

export const dynamic = 'force-dynamic';

function ownerOnly(session: { userType: string }) {
  return session.userType === 'owner' || session.userType === 'system';
}

export async function GET(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!ownerOnly(auth.session!)) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_GOVERNANCE_FORBIDDEN' }, { status: 403 });
  }

  const agentId = req.nextUrl.searchParams.get('agentId');
  const rows = await db.select().from(capabilityGrantsV2)
    .where(agentId ? eq(capabilityGrantsV2.agentId, agentId) : undefined)
    .orderBy(desc(capabilityGrantsV2.createdAt));
  return NextResponse.json({ ok: true, capabilities: AGENT_CAPABILITIES, grants: rows });
}

const GrantInput = z.object({
  agentId: z.string().trim().min(1).max(128),
  capability: z.string().refine(isAgentCapability, 'Unsupported capability'),
  resourceScope: z.string().trim().min(1).max(256)
    .refine((value) => !/[\r\n\0]/.test(value) && (!value.includes('*') || (value.endsWith('*') && value.indexOf('*') === value.length - 1 && value.length > 1)), 'Use an exact scope or a single trailing prefix wildcard'),
  expiresAt: z.string().datetime(),
  reason: z.string().trim().min(8).max(500),
});

export async function POST(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!ownerOnly(auth.session!)) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_GOVERNANCE_FORBIDDEN' }, { status: 403 });
  }

  const parsed = GrantInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'INVALID_CAPABILITY_GRANT', details: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;
  const now = new Date().toISOString();
  const expiry = new Date(input.expiresAt).getTime();
  const maxExpiry = Date.now() + 90 * 24 * 60 * 60 * 1000;
  if (expiry <= Date.now() || expiry > maxExpiry) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_EXPIRY_MUST_BE_WITHIN_90_DAYS' }, { status: 400 });
  }

  const [agent] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, input.agentId)).limit(1);
  if (!agent) return NextResponse.json({ ok: false, error: 'AGENT_NOT_FOUND' }, { status: 404 });

  const id = generateId('cap');
  const grant = {
    id,
    agentId: input.agentId,
    capability: input.capability,
    resourceScope: input.resourceScope,
    grantedBy: auth.session!.userId,
    reason: input.reason,
    expiresAt: input.expiresAt ? new Date(input.expiresAt).toISOString() : null,
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction(async (tx) => {
    await tx.insert(capabilityGrantsV2).values(grant);
    await tx.insert(auditLogV2).values({
      id: generateId('audit'),
      actor: auth.session!.userId,
      action: 'capability_granted',
      target: id,
      details: JSON.stringify({ agentId: input.agentId, capability: input.capability, resourceScope: input.resourceScope, expiresAt: grant.expiresAt, reason: grant.reason }),
      createdAt: now,
    });
  });

  return NextResponse.json({ ok: true, grant }, { status: 201 });
}
