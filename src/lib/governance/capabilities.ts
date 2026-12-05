import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { db } from '@/db';
import { capabilityGrantsV2 } from '@/db/schema';

export const AGENT_CAPABILITIES = [
  'tasks.read',
  'tasks.write',
  'memory.read',
  'memory.write',
  'chat.respond',
  'discussions.manage',
  'proposals.create',
  'proposals.approve',
  'bridge.jobs.read',
  'bridge.jobs.write',
  'network.http',
  'filesystem.read',
  'filesystem.write',
  'subprocess.exec',
] as const;

export type AgentCapability = (typeof AGENT_CAPABILITIES)[number];

export function isAgentCapability(value: unknown): value is AgentCapability {
  return typeof value === 'string' && (AGENT_CAPABILITIES as readonly string[]).includes(value);
}

/** Scopes are exact identifiers or a trailing-prefix wildcard; no regex/glob evaluation. */
export function capabilityResourceMatches(scope: string, resource: string): boolean {
  if (scope === '*') return true;
  if (scope.endsWith('*')) return resource.startsWith(scope.slice(0, -1));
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
    or(isNull(capabilityGrantsV2.expiresAt), gt(capabilityGrantsV2.expiresAt, now)),
  )).orderBy(desc(capabilityGrantsV2.createdAt)).limit(100);

  const grant = grants.find((candidate) => capabilityResourceMatches(candidate.resourceScope, input.resource));
  return grant
    ? { allowed: true, grantId: grant.id, reason: 'ACTIVE_CAPABILITY_GRANT' }
    : { allowed: false, reason: 'CAPABILITY_NOT_GRANTED' };
}
