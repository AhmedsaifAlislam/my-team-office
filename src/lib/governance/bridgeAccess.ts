import { NextRequest, NextResponse } from 'next/server';
import { verifyBridgeTokenHeader } from '@/lib/auth/bridge';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { consumeCapabilityGrant, hasActiveCapabilityGrant } from '@/lib/auth/capabilities';

type BridgeOperation = 'read' | 'write';

/** Bridge credentials identify the canonical ops agent; they do not bypass explicit grants. */
export async function authorizeBridgeJobAccess(
  req: NextRequest,
  operation: BridgeOperation,
  jobType: string,
): Promise<NextResponse | null> {
  const bridge = await verifyBridgeTokenHeader(req);
  let agentId: string | null = null;
  let actor = 'bridge:ops';

  if (bridge.valid) {
    agentId = 'ops';
  } else {
    const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
    const session = auth.session!;
    if (session.userType === 'owner' || session.userType === 'system') return null;
    if (session.userType === 'bridge') {
      agentId = 'ops';
      actor = 'bridge:ops';
    } else if (session.userType === 'agent') {
      agentId = await requireCanonicalAgentId(session.userId);
      actor = session.userId;
    } else {
      return NextResponse.json({ ok: false, error: 'BRIDGE_CAPABILITY_FORBIDDEN' }, { status: 403 });
    }
  }

  const capability = operation === 'read' ? 'bridge.jobs.read' : 'bridge.jobs.write';
  const resource = `bridge.jobs/${jobType}`;
  const allowed = operation === 'read'
    ? await hasActiveCapabilityGrant({ agentId, capability, resource })
    : await consumeCapabilityGrant({ agentId, capability, resource, actor });

  if (!allowed) {
    return NextResponse.json({
      ok: false,
      error: 'BRIDGE_CAPABILITY_NOT_GRANTED',
      capability,
      resource,
    }, { status: 403 });
  }
  return null;
}
