import { NextRequest, NextResponse } from 'next/server';
import { verifyBridgeTokenHeader } from '@/lib/auth/bridge';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { authorizeAgentCapability, hasSessionCapability } from './capabilities';

type BridgeOperation = 'read' | 'write';

/**
 * Bridge tokens are machine credentials, not blanket permission grants.
 * The browser bridge acts on behalf of the canonical operations agent.
 * Interactive agent sessions must hold the same explicit capability grant.
 * Owner/system sessions retain the existing administrative permission path.
 */
export async function authorizeBridgeJobAccess(
  req: NextRequest,
  operation: BridgeOperation,
  jobType: string,
): Promise<NextResponse | null> {
  const bridge = await verifyBridgeTokenHeader(req);
  let agentId: string | null = null;

  if (bridge.valid) {
    agentId = 'ops';
  } else {
    const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
    const session = auth.session!;
    if (session.userType === 'owner' || session.userType === 'system') {
      if (!agentId) return NextResponse.json({ ok: false, error: 'BRIDGE_CAPABILITY_FORBIDDEN' }, { status: 403 });
  const capability = operation === 'read' ? 'bridge.jobs.read' : 'bridge.jobs.write';
      await hasSessionCapability(session, capability, `bridge.jobs/${jobType}`);
      return null;
    }
    if (session.userType !== 'agent') {
      return NextResponse.json({ ok: false, error: 'BRIDGE_CAPABILITY_FORBIDDEN' }, { status: 403 });
    }
    agentId = await requireCanonicalAgentId(session.userId);
  }

  const capability = operation === 'read' ? 'bridge.jobs.read' : 'bridge.jobs.write';
  const decision = await authorizeAgentCapability({
    agentId,
    capability,
    resource: `bridge.jobs/${jobType}`,
  });
  if (!decision.allowed) {
    return NextResponse.json({
      ok: false,
      error: 'BRIDGE_CAPABILITY_NOT_GRANTED',
      capability,
      resource: `bridge.jobs/${jobType}`,
    }, { status: 403 });
  }
  return null;
}
