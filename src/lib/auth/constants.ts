/**
 * Authentication & Authorization Constants
 * 
 * Centralized definitions for permissions, public routes, and role mappings.
 * Used by middleware, route handlers, and identity resolver.
 */

// ============================================
// PERMISSIONS (12+ distinct permissions)
// ============================================

export const Permission = {
  // Read permissions
  CAN_READ_INBOX: 'canReadInbox',
  CAN_READ_STATE: 'canReadState',
  CAN_READ_DEBUG: 'canReadDebug',
  
  // Write/Action permissions
  CAN_CREATE_TASKS: 'canCreateTasks',
  CAN_PREPARE_INJECTION: 'canPrepareInjection',
  CAN_INJECT: 'canInject',
  CAN_SEND_EXTERNAL: 'canSendExternal',
  CAN_APPROVE: 'canApprove',
  CAN_MANAGE_AGENTS: 'canManageAgents',
  CAN_MANAGE_DISCUSSIONS: 'canManageDiscussions',
  CAN_MANAGE_PROPOSALS: 'canManageProposals',
  CAN_TRIGGER_AUTONOMOUS: 'canTriggerAutonomous',
  CAN_MANAGE_SETTINGS: 'canManageSettings',
  CAN_MANAGE_BRIDGE: 'canManageBridge',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

export const ALL_PERMISSIONS: Permission[] = Object.values(Permission);

// Permission groups for convenience
export const PermissionGroups = {
  READ_ONLY: [
    Permission.CAN_READ_INBOX,
    Permission.CAN_READ_STATE,
  ],
  AGENT_OPERATIONS: [
    Permission.CAN_READ_INBOX,
    Permission.CAN_CREATE_TASKS,
    Permission.CAN_PREPARE_INJECTION,
    Permission.CAN_READ_STATE,
    Permission.CAN_MANAGE_DISCUSSIONS,
    Permission.CAN_TRIGGER_AUTONOMOUS,
  ],
  BRIDGE_OPERATIONS: [
    Permission.CAN_MANAGE_BRIDGE,
    Permission.CAN_READ_INBOX,
  ],
  ADMIN: [
    Permission.CAN_MANAGE_AGENTS,
    Permission.CAN_MANAGE_SETTINGS,
    Permission.CAN_READ_DEBUG,
    Permission.CAN_APPROVE,
    Permission.CAN_INJECT,
    Permission.CAN_SEND_EXTERNAL,
    Permission.CAN_MANAGE_PROPOSALS,
  ],
  OWNER: ALL_PERMISSIONS, // Owner gets all permissions via wildcard
} as const;

// ============================================
// PUBLIC ROUTES (No Auth Required)
// ============================================

export const PUBLIC_API_ROUTES = [
  '/api/auth/login',
  '/api/health', // Basic health check only
] as const;

export const PUBLIC_PAGE_ROUTES = [
  '/login',
  '/_next',
  '/favicon.ico',
] as const;

// Routes that are PUBLIC but still go through middleware (for session attachment)
export const PUBLIC_BUT_TRACKED = [
  // None currently - all API routes require auth except above
] as const;

// ============================================
// ROLE DEFINITIONS
// ============================================

export type AgentRole = 
  | 'owner'           // Human owner (Saif/Sultan) - ALL permissions
  | 'ops_manager'     // نور - Operations manager
  | 'sys_engineer'    // خليفة - Systems engineer  
  | 'idea_scout'      // زين - Idea scout
  | 'app_auditor'     // مؤمن - App auditor
  | 'custom_agent'    // Unknown/custom role — no implicit permissions
  | 'bridge'          // External extension/bridge
  | 'system';         // Internal system processes

// Role to Permission Mapping
export const ROLE_PERMISSIONS: Record<AgentRole, Permission[]> = {
  owner: ALL_PERMISSIONS,
  
  ops_manager: [
    Permission.CAN_READ_INBOX,
    Permission.CAN_CREATE_TASKS,
    Permission.CAN_PREPARE_INJECTION,
    Permission.CAN_READ_STATE,
    Permission.CAN_MANAGE_DISCUSSIONS,
    Permission.CAN_MANAGE_PROPOSALS,
    Permission.CAN_TRIGGER_AUTONOMOUS,
    Permission.CAN_MANAGE_AGENTS,
  ],
  
  sys_engineer: [
    Permission.CAN_READ_INBOX,
    Permission.CAN_PREPARE_INJECTION,
    Permission.CAN_INJECT,
    Permission.CAN_READ_STATE,
    Permission.CAN_TRIGGER_AUTONOMOUS,
  ],
  
  idea_scout: [
    Permission.CAN_READ_INBOX,
    Permission.CAN_CREATE_TASKS,
    Permission.CAN_READ_STATE,
    Permission.CAN_MANAGE_DISCUSSIONS,
  ],
  
  app_auditor: [
    Permission.CAN_READ_INBOX,
    Permission.CAN_READ_STATE,
    Permission.CAN_MANAGE_DISCUSSIONS,
    Permission.CAN_TRIGGER_AUTONOMOUS,
  ],

  // New or unrecognized agents receive no permissions until explicitly assigned.
  custom_agent: [],
  
  bridge: [
    Permission.CAN_MANAGE_BRIDGE,
    Permission.CAN_READ_INBOX,
  ],
  
  system: ALL_PERMISSIONS, // Internal system processes get all
};

// ============================================
// AGENT ID CONSTANTS
// ============================================

// Canonical system agent IDs (exist in database)
export const SYSTEM_AGENT_IDS = {
  OPS: 'ops',
  SULTAN: 'sultan',
} as const;

// Legacy UI agent IDs (map to canonical via adapter)
export const LEGACY_AGENT_IDS = {
  NOUR: 'agent-nour',
  KHALIFA: 'agent-khalifa',
  ZEIN: 'agent-zein',
  MOMEN: 'agent-momen',
} as const;

// Special IDs
export const SPECIAL_IDS = {
  OWNER: 'owner', // Human user, not an agent
} as const;

// All known agent IDs (for validation)
export const KNOWN_AGENT_IDS = [
  SYSTEM_AGENT_IDS.OPS,
  SYSTEM_AGENT_IDS.SULTAN,
  LEGACY_AGENT_IDS.NOUR,
  LEGACY_AGENT_IDS.KHALIFA,
  LEGACY_AGENT_IDS.ZEIN,
  LEGACY_AGENT_IDS.MOMEN,
  SPECIAL_IDS.OWNER,
] as const;

// ============================================
// SESSION CONSTANTS
// ============================================

export const SESSION_COOKIE_NAME = 'auth-session';
export const SESSION_HEADER_NAME = 'authorization';
export const BRIDGE_TOKEN_HEADER = 'x-bridge-token';

export const SESSION_DEFAULTS = {
  MAX_AGE_SECONDS: 60 * 60 * 24 * 7, // 7 days
  RENEWAL_THRESHOLD_SECONDS: 60 * 60 * 24, // 1 day before expiry
} as const;

// ============================================
// HELPER FUNCTIONS
// ============================================

export function isPublicApiRoute(pathname: string): boolean {
  return PUBLIC_API_ROUTES.some(route => 
    pathname === route || pathname.startsWith(route + '/')
  );
}

export function isPublicPageRoute(pathname: string): boolean {
  return PUBLIC_PAGE_ROUTES.some(route => 
    pathname === route || pathname.startsWith(route + '/')
  );
}

export function isStaticAsset(pathname: string): boolean {
  return (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/static/') ||
    pathname.includes('.') && !pathname.startsWith('/api/')
  );
}

export function isApiRoute(pathname: string): boolean {
  return pathname.startsWith('/api/');
}