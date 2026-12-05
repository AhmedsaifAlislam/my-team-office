import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { agents, auditLogV2, capabilityGrantsV2, ordersV2, tasksV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { generateId } from '@/lib/utils';
import { CAPABILITY_MANIFEST, isCapabilityName } from '@/lib/auth/capabilities';

export const dynamic = 'force-dynamic';

async function requireOwner(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_SETTINGS);
  if (!auth.authorized) return { auth, response: auth.response! };
  if (auth.session?.userType !== 'owner') {
    return { auth, response: NextResponse.json({ ok: false, error: 'OWNER_ONLY' }, { status: 403 }) };
  }
  return { auth, response: null };
}

export async function GET(req: NextRequest) {
  const { response } = await requireOwner(req);
  if (response) return response;
  try {
    const grants = await db.select().from(capabilityGrantsV2)
      .orderBy(desc(capabilityGrantsV2.createdAt)).limit(200);
    return NextResponse.json({ ok: true, grants, manifest: CAPABILITY_MANIFEST }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_LIST_UNAVAILABLE' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { auth, response } = await requireOwner(req);
  if (response) return response;

  try {
    const body = await req.json().catch(() => ({})) as {
      agentId?: unknown;
      taskId?: unknown;
      capability?: unknown;
      resource?: unknown;
      expiresAt?: unknown;
      maxUses?: unknown;
      reason?: unknown;
    };

    const capability = body.capability;
    const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
    const taskId = typeof body.taskId === 'string' && body.taskId.trim() ? body.taskId.trim() : null;
    const resource = typeof body.resource === 'string' ? body.resource.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const maxUses = Number(body.maxUses);
    const expiresAt = typeof body.expiresAt === 'string' ? new Date(body.expiresAt) : null;

    if (!agentId || !isCapabilityName(capability) || !resource || resource.length > 180 ||
        /[\u0000-\u001f]/.test(resource) || !reason || reason.length > 500 ||
        !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000 ||
        !expiresAt || !Number.isFinite(expiresAt.getTime())) {
      return NextResponse.json({ ok: false, error: 'INVALID_CAPABILITY_GRANT' }, { status: 400 });
    }

    const manifest = CAPABILITY_MANIFEST[capability];
    if (taskId && !manifest.taskScoped) {
      return NextResponse.json({ ok: false, error: 'TASK_SCOPE_NOT_SUPPORTED_FOR_CAPABILITY' }, { status: 400 });
    }
    if (!resource.startsWith(manifest.resourcePrefix)) {
      return NextResponse.json({ ok: false, error: 'RESOURCE_SCOPE_MISMATCH' }, { status: 400 });
    }

    const now = new Date();
    const expiry = expiresAt.toISOString();
    const maxExpiry = now.getTime() + 30 * 24 * 60 * 60 * 1000;
    if (expiresAt.getTime() <= now.getTime() || expiresAt.getTime() > maxExpiry) {
      return NextResponse.json({ ok: false, error: 'EXPIRY_OUT_OF_RANGE' }, { status: 400 });
    }

    const [agent] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId)).limit(1);
    if (!agent) return NextResponse.json({ ok: false, error: 'AGENT_NOT_FOUND' }, { status: 404 });
    const resourceId = resource.slice(manifest.resourcePrefix.length);
    if (!resourceId) return NextResponse.json({ ok: false, error: 'RESOURCE_ID_REQUIRED' }, { status: 400 });
    if (manifest.resourceType === 'order') {
      const [resourceOrder] = await db.select({ id: ordersV2.id }).from(ordersV2).where(eq(ordersV2.id, resourceId)).limit(1);
      if (!resourceOrder) return NextResponse.json({ ok: false, error: 'ORDER_NOT_FOUND' }, { status: 404 });
    } else if (manifest.resourceType === 'bridge_job') {
      if (!['erp_inject', 'maintenance_analyze'].includes(resourceId)) {
        return NextResponse.json({ ok: false, error: 'UNSUPPORTED_BRIDGE_JOB_RESOURCE' }, { status: 400 });
      }
    }
    if (taskId) {
      const [task] = await db.select({ id: tasksV2.id }).from(tasksV2).where(eq(tasksV2.id, taskId)).limit(1);
      if (!task) return NextResponse.json({ ok: false, error: 'TASK_NOT_FOUND' }, { status: 404 });
    }

    const createdAt = now.toISOString();
    const grant = {
      id: generateId('cap'),
      agentId,
      taskId,
      capability,
      resource,
      grantedBy: auth.session!.userId,
      reason,
      status: 'active',
      maxUses,
      usedCount: 0,
      startsAt: createdAt,
      expiresAt: expiry,
      revokedAt: null,
      createdAt,
      updatedAt: createdAt,
    };

    await db.transaction(async (tx) => {
      await tx.insert(capabilityGrantsV2).values(grant);
      await tx.insert(auditLogV2).values({
        id: generateId('audit'),
        actor: auth.session!.userId,
        action: 'capability_grant_created',
        target: grant.id,
        details: JSON.stringify({
          agentId, taskId, capability, resource,
          maxUses, expiresAt: expiry, risk: manifest.risk, reason,
        }),
        createdAt,
      });
    });

    return NextResponse.json({ ok: true, grant }, { status: 201 });
  } catch (error) {
    console.error('[capabilities] create failed:', error);
    return NextResponse.json({ ok: false, error: 'CAPABILITY_CREATE_FAILED' }, { status: 500 });
  }
}
