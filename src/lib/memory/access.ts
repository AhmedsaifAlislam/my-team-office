import type { Session } from '@/lib/auth/session';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { Permission, sessionHasPermission } from '@/lib/auth/permissions';
import { getAgentProjectIds } from './service';
import type { MemoryV2 } from '@/db/schema/memories';

export interface MemoryActorContext {
  agentId: string;
  actorId: string;
  isOwner: boolean;
  canManageShared: boolean;
  projectIds: string[];
}

export async function resolveMemoryActorContext(
  session: Session,
  requestedAgentId?: string | null,
): Promise<MemoryActorContext> {
  const isOwner = session.userType === 'owner' || session.userType === 'system';
  if (!isOwner && session.userType !== 'agent') {
    throw new Error('MEMORY_ACCESS_FORBIDDEN');
  }

  const sessionAgentId = session.userType === 'agent'
    ? await requireCanonicalAgentId(session.userId)
    : null;

  let agentId = sessionAgentId ?? 'ops';
  if (isOwner && requestedAgentId) {
    agentId = await requireCanonicalAgentId(requestedAgentId);
  } else if (!isOwner && requestedAgentId) {
    const requestedCanonical = await requireCanonicalAgentId(requestedAgentId);
    if (requestedCanonical !== sessionAgentId) throw new Error('MEMORY_AGENT_SCOPE_FORBIDDEN');
  }

  const canManageShared = isOwner || sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
  const projectIds = await getAgentProjectIds(agentId);
  return { agentId, actorId: session.userId, isOwner, canManageShared, projectIds };
}

export function canReadMemory(memory: MemoryV2, actor: MemoryActorContext): boolean {
  if (actor.isOwner) return true;
  if (memory.scope === 'agent_private') return memory.agentId === actor.agentId;
  if (memory.scope === 'team_shared') return true;
  if (memory.scope === 'project') {
    return Boolean(memory.projectId && (
      actor.canManageShared || actor.projectIds.includes(memory.projectId)
    ));
  }
  return false;
}

export function canWriteMemory(memory: MemoryV2, actor: MemoryActorContext): boolean {
  if (actor.isOwner) return true;
  if (memory.scope === 'agent_private') return memory.agentId === actor.agentId;
  if (memory.scope === 'team_shared') return actor.canManageShared;
  if (memory.scope === 'project') {
    return Boolean(memory.projectId && (
      actor.canManageShared || actor.projectIds.includes(memory.projectId)
    ));
  }
  return false;
}
