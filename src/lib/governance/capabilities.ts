import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { auditLogV2, capabilityGrantsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requireCanonicalAgentId } from '@/lib/auth/identity';

export const AGENT_CAPABILITIES = [
  'tasks.read',
  'tasks.write',
  'memory.read',
  'memory.write',
  'chat.respond',
  'chat.read',
  'discussions.manage',
  'discussions.read',
  'proposals.create',
  'proposals.approve',
  'orders.approve',
  'orders.auto_approve',
  'runtime.trigger',
  'bridge.jobs.read',
  'bridge.jobs.write',
  'inbox.write',
  'windows.manage',
  'windows.read',
  'agents.manage',
  'settings.manage',
  'network.http',
  'filesystem.read',
  'filesystem.write',
  'subprocess.exec',
] as const;

export type AgentCapability = (typeof AGENT_CAPABILITIES)[number];

export function isAgentCapability(value: unknown): value is AgentCapability {
  return typeof value === 'string' && (AGENT_CAPABILITIES as readonly string[]).includes(value);
}

/** Scopes are exact identifiers or a single trailing-prefix wildcard. */
export function capabilityResourceMatches(scope: string, resource: string): boolean {
  if (!scope || scope === '*') return false;
  if (scope.endsWith('*')) {
    if (scope.length < 2 || scope.slice(0, -1).includes('*')) return false;
    return resource.startsWith(scope.slice(0, -1));
  }
  return scope === resource;
}

export async function authorizeAgentCapability(input: {
  agentId: string;
  capability: AgentCapability;
  resource: string;
}): Promise<{ allowed: boolean; grantId?: string; reason: string }> {
  const now = new Date().toISOString();
  const grants = await db.select().from(capabilityGrantsV2).where(and(
    eq(capabilityGrantsV2.agentId, input.agentId),
    eq(capabilityGrantsV2.capability, input.capability),
    isNull(capabilityGrantsV2.revokedAt),
    gt(capabilityGrantsV2.expiresAt, now),
  )).orderBy(desc(capabilityGrantsV2.createdAt));

  const grant = grants.find((candidate) => capabilityResourceMatches(candidate.resourceScope, input.resource));
  if (grant) {
    await db.insert(auditLogV2).values({
      id: generateId('audit'),
      actor: input.agentId,
      action: 'capability_authorized',
      target: grant.id,
      details: JSON.stringify({ capability: input.capability, resource: input.resource }),
      createdAt: now,
    });
    return { allowed: true, grantId: grant.id, reason: 'ACTIVE_CAPABILITY_GRANT' };
  }

  await db.insert(auditLogV2).values({
    id: generateId('audit'),
    actor: input.agentId,
    action: 'capability_denied',
    target: `${input.capability}:${input.resource}`,
    details: JSON.stringify({ capability: input.capability, resource: input.resource, reason: 'CAPABILITY_NOT_GRANTED' }),
    createdAt: now,
  });
  return { allowed: false, reason: 'CAPABILITY_NOT_GRANTED' };
}

/** Role permission checks remain necessary; this adds a second, explicit
 * capability gate for agent-originated actions. Owners/system principals use
 * the existing administrative permission model. */
export async function hasSessionCapability(
  session: { userType: string; userId: string },
  capability: AgentCapability,
  resource: string,
): Promise<boolean> {
  if (session.userType === 'owner' || session.userType === 'system') {
    const now = new Date().toISOString();
    await db.insert(auditLogV2).values({
      id: generateId('audit'),
      actor: session.userId,
      action: 'capability_owner_override',
      target: `${capability}:${resource}`,
      details: JSON.stringify({ capability, resource, principalType: session.userType }),
      createdAt: now,
    });
    return true;
  }
  if (session.userType !== 'agent') return false;
  const agentId = await requireCanonicalAgentId(session.userId);
  const decision = await authorizeAgentCapability({ agentId, capability, resource });
  return decision.allowed;
}
