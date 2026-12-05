/**
 * Canonical Agent Identity Resolver
 * 
 * Single source of truth for agent identities with legacy adapter.
 * Database (agents_v2) is the canonical source. All other definitions
 * are legacy/compat and map through this resolver.
 * 
 * NEVER create a third identity definition - always use this resolver.
 */

import type { AgentPermissions } from '@/lib/types';
import {
  Permission,
  SYSTEM_AGENT_IDS,
  LEGACY_AGENT_IDS,
  SPECIAL_IDS,
  AgentRole,
  ROLE_PERMISSIONS,
  type AgentRole as AgentRoleType,
} from './constants';

// ============================================
// TYPES
// ============================================

export interface CanonicalAgent {
  id: string;
  name: string;
  roleTitle: string;
  roleCode: string;
  personaPrompt: string;
  criticalLens: string;
  modelId: string;
  fallbackModelId: string | null;
  zone: string;
  status: string;
  energy: number;
  morale: number;
  canMutateApps: boolean;
  color: string;
  createdAt: string;
  updatedAt: string;
  // Computed from role
  permissions: AgentPermissions;
  role: AgentRoleType;
}

export interface ResolvedIdentity {
  canonicalId: string;
  displayName: string;
  role: AgentRoleType;
  permissions: Permission[];
  isLegacy: boolean;
  isSystem: boolean;
  isOwner: boolean;
  source: 'database' | 'legacy-map' | 'system' | 'owner';
}

// Legacy ID to Canonical ID mapping
const LEGACY_TO_CANONICAL: Record<string, string> = {
  [LEGACY_AGENT_IDS.NOUR]: SYSTEM_AGENT_IDS.OPS,      // agent-nour → ops (نور)
  [LEGACY_AGENT_IDS.KHALIFA]: SYSTEM_AGENT_IDS.SULTAN, // agent-khalifa → sultan (خليفة)
  [LEGACY_AGENT_IDS.ZEIN]: 'agent-zein',               // May not exist in DB yet
  [LEGACY_AGENT_IDS.MOMEN]: 'agent-momen',             // May not exist in DB yet
};

// Role code to AgentRole mapping
const ROLE_CODE_TO_ROLE: Record<string, AgentRoleType> = {
  OPS_LEAD: 'ops_manager',
  OPS_MANAGER: 'ops_manager',
  ELARABY_SYS: 'sys_engineer',
  SULTAN_OPS: 'sys_engineer',
  SYS_ENGINEER: 'sys_engineer',
  SYSTEMS_ENGINEER: 'sys_engineer',
  IDEA_SCOUT: 'idea_scout',
  APP_AUDITOR: 'app_auditor',
  CUSTOM_AGENT: 'custom_agent',
};

// ============================================
// CACHE (Simple in-memory, reset on deploy)
// ============================================

const agentCache = new Map<string, CanonicalAgent>();
const cacheTimestamp = new Map<string, number>();
const CACHE_TTL_MS = 60_000; // 1 minute

// ============================================
// HELPER: Convert Permission[] to AgentPermissions
// ============================================

function permissionsToAgentPermissions(perms: Permission[]): AgentPermissions {
  const permSet = new Set(perms);
  const hasWildcard = permSet.has('*' as Permission);
  
  return {
    canReadInbox: hasWildcard || permSet.has(Permission.CAN_READ_INBOX),
    canCreateTasks: hasWildcard || permSet.has(Permission.CAN_CREATE_TASKS),
    canPrepareInjection: hasWildcard || permSet.has(Permission.CAN_PREPARE_INJECTION),
    canInject: hasWildcard || permSet.has(Permission.CAN_INJECT),
    canSendExternal: hasWildcard || permSet.has(Permission.CAN_SEND_EXTERNAL),
    canApprove: hasWildcard || permSet.has(Permission.CAN_APPROVE),
    canManageAgents: hasWildcard || permSet.has(Permission.CAN_MANAGE_AGENTS),
    canManageDiscussions: hasWildcard || permSet.has(Permission.CAN_MANAGE_DISCUSSIONS),
    canManageProposals: hasWildcard || permSet.has(Permission.CAN_MANAGE_PROPOSALS),
    canTriggerAutonomous: hasWildcard || permSet.has(Permission.CAN_TRIGGER_AUTONOMOUS),
    canManageSettings: hasWildcard || permSet.has(Permission.CAN_MANAGE_SETTINGS),
    canManageBridge: hasWildcard || permSet.has(Permission.CAN_MANAGE_BRIDGE),
    canReadState: hasWildcard || permSet.has(Permission.CAN_READ_STATE),
    canReadDebug: hasWildcard || permSet.has(Permission.CAN_READ_DEBUG),
  };
}

// ============================================
// CORE RESOLVER FUNCTIONS
// ============================================

/**
 * Get canonical agent from database
 * This is the SINGLE SOURCE OF TRUTH
 */
async function getAgentFromDb(agentId: string): Promise<CanonicalAgent | null> {
  // Check cache first
  const cached = agentCache.get(agentId);
  const ts = cacheTimestamp.get(agentId);
  if (cached && ts && Date.now() - ts < CACHE_TTL_MS) {
    return cached;
  }

  try {
    const { db } = await import('@/db');
    const { agents } = await import('@/db/schema/agents');
    const { eq } = await import('drizzle-orm');

    const rows = await db
      .select()
      .from(agents)
      .where(eq(agents.id, agentId))
      .limit(1);

    if (rows.length === 0) return null;

    const row = rows[0];
    const role = mapRoleCodeToRole(row.roleCode);
    const rolePerms = ROLE_PERMISSIONS[role] || [];
    
    const agent: CanonicalAgent = {
      id: row.id,
      name: row.name,
      roleTitle: row.roleTitle,
      roleCode: row.roleCode,
      personaPrompt: row.personaPrompt,
      criticalLens: row.criticalLens,
      modelId: row.modelId,
      fallbackModelId: row.fallbackModelId,
      zone: row.zone,
      status: row.status,
      energy: row.energy,
      morale: row.morale,
      canMutateApps: row.canMutateApps,
      color: row.color,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      permissions: permissionsToAgentPermissions(rolePerms),
      role,
    };

    // Cache it
    agentCache.set(agentId, agent);
    cacheTimestamp.set(agentId, Date.now());

    return agent;
  } catch (error) {
    console.error(`[identity] DB lookup failed for ${agentId}:`, error);
    return null;
  }
}

/**
 * Find agent by name (fallback for legacy IDs)
 */
async function findAgentByName(name: string): Promise<CanonicalAgent | null> {
  try {
    const { db } = await import('@/db');
    const { agents } = await import('@/db/schema/agents');
    const { eq } = await import('drizzle-orm');

    const rows = await db
      .select()
      .from(agents)
      .where(eq(agents.name, name))
      .limit(1);

    if (rows.length === 0) return null;

    const row = rows[0];
    const role = mapRoleCodeToRole(row.roleCode);
    const rolePerms = ROLE_PERMISSIONS[role] || [];
    
    return {
      id: row.id,
      name: row.name,
      roleTitle: row.roleTitle,
      roleCode: row.roleCode,
      personaPrompt: row.personaPrompt,
      criticalLens: row.criticalLens,
      modelId: row.modelId,
      fallbackModelId: row.fallbackModelId,
      zone: row.zone,
      status: row.status,
      energy: row.energy,
      morale: row.morale,
      canMutateApps: row.canMutateApps,
      color: row.color,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      permissions: permissionsToAgentPermissions(rolePerms),
      role,
    };
  } catch (error) {
    console.error(`[identity] Name lookup failed for ${name}:`, error);
    return null;
  }
}

/**
 * Map roleCode to AgentRole
 */
function mapRoleCodeToRole(roleCode: string): AgentRoleType {
  const normalized = roleCode.trim().toUpperCase().replace(/[\\s-]+/g, '_');
  return ROLE_CODE_TO_ROLE[normalized] || 'custom_agent';
}

/**
 * Get permissions for a role
 */
function getPermissionsForRole(role: AgentRoleType): Permission[] {
  return ROLE_PERMISSIONS[role] || [];
}

// ============================================
// PUBLIC API
// ============================================

/**
 * Resolve any agent ID input to canonical identity
 */
export async function resolveAgentIdentity(inputId: string): Promise<ResolvedIdentity | null> {
  if (!inputId || typeof inputId !== 'string') return null;

  const trimmed = inputId.trim();
  if (!trimmed) return null;

  // Special: Owner (human user)
  if (trimmed === SPECIAL_IDS.OWNER) {
    return {
      canonicalId: SPECIAL_IDS.OWNER,
      displayName: 'صاحب العمل',
      role: 'owner',
      permissions: ROLE_PERMISSIONS.owner,
      isLegacy: false,
      isSystem: false,
      isOwner: true,
      source: 'owner',
    };
  }

  // 1. Resolve explicit legacy aliases before exact matches. If both an old
  // alias row and its canonical row exist, all auth decisions must converge
  // on the canonical row rather than whichever ID happened to be queried.
  let agent: CanonicalAgent | null = null;
  const canonicalFromLegacy = LEGACY_TO_CANONICAL[trimmed];
  if (canonicalFromLegacy) {
    agent = await getAgentFromDb(canonicalFromLegacy);
    if (agent) {
      return {
        canonicalId: agent.id,
        displayName: agent.name,
        role: agent.role,
        permissions: getPermissionsForRole(agent.role),
        isLegacy: true,
        isSystem: [SYSTEM_AGENT_IDS.OPS, SYSTEM_AGENT_IDS.SULTAN].includes(agent.id as typeof SYSTEM_AGENT_IDS.OPS),
        isOwner: false,
        source: 'legacy-map',
      };
    }
  }

  // 2. Exact database match for canonical IDs and custom agents.
  agent = await getAgentFromDb(trimmed);
  if (agent) {
    return {
      canonicalId: agent.id,
      displayName: agent.name,
      role: agent.role,
      permissions: getPermissionsForRole(agent.role),
      isLegacy: false,
      isSystem: [SYSTEM_AGENT_IDS.OPS, SYSTEM_AGENT_IDS.SULTAN].includes(agent.id as typeof SYSTEM_AGENT_IDS.OPS),
      isOwner: false,
      source: 'database',
    };
  }

  // 3. Try name match in database (for legacy IDs that might not map directly)
  const legacyNameMap: Record<string, string> = {
    [LEGACY_AGENT_IDS.NOUR]: 'نور',
    [LEGACY_AGENT_IDS.KHALIFA]: 'خليفة',
    [LEGACY_AGENT_IDS.ZEIN]: 'زين',
    [LEGACY_AGENT_IDS.MOMEN]: 'مؤمن',
  };

  const nameToSearch = legacyNameMap[trimmed] || trimmed;
  agent = await findAgentByName(nameToSearch);
  if (agent) {
    return {
      canonicalId: agent.id,
      displayName: agent.name,
      role: agent.role,
      permissions: getPermissionsForRole(agent.role),
      isLegacy: true,
      isSystem: false,
      isOwner: false,
      source: 'database',
    };
  }

  // 4. System IDs that might not be in DB yet
  if (trimmed === SYSTEM_AGENT_IDS.OPS || trimmed === SYSTEM_AGENT_IDS.SULTAN) {
    const role = trimmed === SYSTEM_AGENT_IDS.OPS ? 'ops_manager' : 'sys_engineer';
    return {
      canonicalId: trimmed,
      displayName: trimmed === SYSTEM_AGENT_IDS.OPS ? 'نور' : 'السلطان',
      role,
      permissions: getPermissionsForRole(role),
      isLegacy: false,
      isSystem: true,
      isOwner: false,
      source: 'system',
    };
  }

  // 5. Unknown identity
  return null;
}

/**
 * Get canonical agent ID from any input
 * Throws if unknown (use for auth decisions)
 */
export async function requireCanonicalAgentId(inputId: string): Promise<string> {
  const resolved = await resolveAgentIdentity(inputId);
  if (!resolved) {
    throw new Error(`Unknown agent identity: ${inputId}`);
  }
  return resolved.canonicalId;
}

/**
 * Get permissions for an agent ID (resolved)
 */
export async function getAgentPermissions(inputId: string): Promise<Permission[]> {
  const resolved = await resolveAgentIdentity(inputId);
  return resolved?.permissions || [];
}

/**
 * Check if agent has specific permission
 */
export async function agentHasPermission(
  inputId: string, 
  permission: Permission
): Promise<boolean> {
  const permissions = await getAgentPermissions(inputId);
  return permissions.includes(permission) || permissions.includes('*' as Permission);
}

/**
 * Get full canonical agent data (for route handlers needing details)
 */
export async function getCanonicalAgent(inputId: string): Promise<CanonicalAgent | null> {
  const resolved = await resolveAgentIdentity(inputId);
  if (!resolved) return null;
 
  if (resolved.source === 'database' || resolved.source === 'legacy-map') {
    return getAgentFromDb(resolved.canonicalId);
  }
 
  // System/owner agents - return minimal
  return null;
}

/**
 * Clear identity cache (useful for testing or after agent updates)
 */
export function clearIdentityCache(): void {
  agentCache.clear();
  cacheTimestamp.clear();
}

/**
 * Check if an ID is a known legacy ID
 */
export function isLegacyAgentId(id: string): boolean {
  return Object.values(LEGACY_AGENT_IDS).includes(id as any) ||
         Object.values(SYSTEM_AGENT_IDS).includes(id as any);
}

/**
 * Get display name for any agent ID (for UI)
 */
export async function getAgentDisplayName(inputId: string): Promise<string> {
  const resolved = await resolveAgentIdentity(inputId);
  return resolved?.displayName || inputId;
}

/**
 * Validate that an agent ID is known (for input validation)
 */
export async function isKnownAgentId(inputId: string): Promise<boolean> {
  const resolved = await resolveAgentIdentity(inputId);
  return resolved !== null;
}