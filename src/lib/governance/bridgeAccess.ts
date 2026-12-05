import { NextRequest, NextResponse } from 'next/server';
import { verifyBridgeTokenHeader } from '@/lib/auth/bridge';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { authorizeAgentCapability, hasSessionCapability } from './capabilities';

type BridgeOperation = 'read' | 'write';

const SUPPORTED_BRIDGE_JOB_TYPES = new Set(['erp_inject', 'maintenance_analyze']);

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
  if (!SUPPORTED_BRIDGE_JOB_TYPES.has(jobType)) {
    return NextResponse.json({ ok: false, error: 'UNSUPPORTED_BRIDGE_JOB_TYPE' }, { status: 400 });
  }

  const bridge = await verifyBridgeTokenHeader(req);
  let agentId: string | null = null;
  const capability = operation === 'read' ? 'bridge.jobs.read' : 'bridge.jobs.write';
  const resource = `bridge.jobs/${jobType}`;

  if (bridge.valid) {
    agentId = 'ops';
  } else {
    const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
    const session = auth.session!;

    if (session.userType === 'owner' || session.userType === 'system') {
      await hasSessionCapability(session, capability, resource);
      return null;
    }
    if (session.userType !== 'agent') {
      return NextResponse.json({ ok: false, error: 'BRIDGE_CAPABILITY_FORBIDDEN' }, { status: 403 });
    }
    agentId = await requireCanonicalAgentId(session.userId);
  }

  const decision = await authorizeAgentCapability({
    agentId,
    capability,
    resource,
  });
  if (!decision.allowed) {
    return NextResponse.json({
      ok: false,
      error: 'BRIDGE_CAPABILITY_NOT_GRANTED',
      capability,
      resource,
    }, { status: 403 });
  }
  return null;
}
