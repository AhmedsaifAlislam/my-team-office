/**
 * Permission Checking & Authorization Helpers
 * 
 * Used by route handlers to enforce fine-grained authorization.
 * Middleware does coarse-grained (authenticated vs not), routes do fine-grained.
 */

import { NextRequest } from 'next/server';
import { getSessionFromHeaders, type Session } from './session';
import { type Permission as PermissionType, ROLE_PERMISSIONS, AgentRole, ALL_PERMISSIONS } from './constants';
import * as Constants from './constants';
import { agentHasPermission, getAgentPermissions } from './identity';

// Re-export Permission type and value
export const Permission = Constants.Permission;
export { ALL_PERMISSIONS };
export type Permission = PermissionType;

// ============================================
// PERMISSION CHECK RESULT
// ============================================

export interface AuthCheckResult {
  authorized: boolean;
  session?: Session;
  error?: string;
  requiredPermission?: Permission;
}

/**
 * Check if session has a specific permission
 * Supports wildcard '*' for owner
 */
export function sessionHasPermission(session: Session, permission: Permission): boolean {
  if (!session?.permissions) return false;
  return session.permissions.includes(permission) || session.permissions.includes('*' as Permission);
}

/**
 * Check if session has ANY of the given permissions (OR logic)
 */
export function sessionHasAnyPermission(session: Session, permissions: Permission[]): boolean {
  if (!session?.permissions) return false;
  return permissions.some(p => session.permissions.includes(p) || session.permissions.includes('*' as Permission));
}

/**
 * Check if session has ALL of the given permissions (AND logic)
 */
export function sessionHasAllPermissions(session: Session, permissions: Permission[]): boolean {
  if (!session?.permissions) return false;
  return permissions.every(p => session.permissions.includes(p) || session.permissions.includes('*' as Permission));
}

/**
 * Get the role from session
 */
export function getSessionRole(session: Session): AgentRole | null {
  if (!session?.userType) return null;
  return session.userType as AgentRole;
}

/**
 * Check if session is owner
 */
export function isOwnerSession(session: Session): boolean {
  return session?.userId === 'owner' || session?.userType === 'owner';
}

/**
 * Check if session is bridge
 */
export function isBridgeSession(session: Session): boolean {
  return session?.userType === 'bridge';
}

// ============================================
// ROUTE HELPER FUNCTIONS
// ============================================

/**
 * Require a specific permission - returns 403 response if not authorized
 * Usage in route handler:
 *   const auth = requirePermission(req, Permission.CAN_INJECT);
 *   if (!auth.authorized) return auth.response!;
 */
export function requirePermission(
  request: NextRequest, 
  permission: Permission
): AuthCheckResult & { response?: Response } {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      requiredPermission: permission,
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  if (!sessionHasPermission(session, permission)) {
    return {
      authorized: false,
      session,
      error: `Permission denied: ${permission} required`,
      requiredPermission: permission,
      response: new Response(
        JSON.stringify({ 
          ok: false, 
          error: `Insufficient permissions: ${permission} required`,
          code: 'FORBIDDEN',
          required: permission,
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

/**
 * Require ANY of the given permissions (OR logic)
 */
export function requireAnyPermission(
  request: NextRequest, 
  permissions: Permission[]
): AuthCheckResult & { response?: Response } {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  if (!sessionHasAnyPermission(session, permissions)) {
    return {
      authorized: false,
      session,
      error: `Permission denied: one of [${permissions.join(', ')}] required`,
      response: new Response(
        JSON.stringify({ 
          ok: false, 
          error: `Insufficient permissions: one of [${permissions.join(', ')}] required`,
          code: 'FORBIDDEN',
          required: permissions,
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

/**
 * Require ALL of the given permissions (AND logic)
 */
export function requireAllPermissions(
  request: NextRequest, 
  permissions: Permission[]
): AuthCheckResult & { response?: Response } {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  if (!sessionHasAllPermissions(session, permissions)) {
    return {
      authorized: false,
      session,
      error: `Permission denied: all of [${permissions.join(', ')}] required`,
      response: new Response(
        JSON.stringify({ 
          ok: false, 
          error: `Insufficient permissions: all of [${permissions.join(', ')}] required`,
          code: 'FORBIDDEN',
          required: permissions,
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

/**
 * Quick auth check - just verifies authenticated (any valid session)
 */
export function requireAuth(request: NextRequest): AuthCheckResult & { response?: Response } {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

/**
 * Require owner session
 */
export function requireOwner(request: NextRequest): AuthCheckResult & { response?: Response } {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  if (!isOwnerSession(session)) {
    return {
      authorized: false,
      session,
      error: 'Owner access required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Owner access required', code: 'FORBIDDEN' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

/**
 * Require agent session (not bridge, not owner)
 */
export function requireAgent(request: NextRequest): AuthCheckResult & { response?: Response } {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  if (session.userType !== 'agent') {
    return {
      authorized: false,
      session,
      error: 'Agent access required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Agent access required', code: 'FORBIDDEN' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

/**
 * Require bridge session
 */
export function requireBridge(request: NextRequest): AuthCheckResult & { response?: Response } {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  if (!isBridgeSession(session)) {
    return {
      authorized: false,
      session,
      error: 'Bridge access required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Bridge access required', code: 'FORBIDDEN' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

// ============================================
// AGENT-SPECIFIC PERMISSION CHECKS
// ============================================

/**
 * Check an agent permission against the current database role instead of
 * relying only on the permissions snapshot embedded in a long-lived JWT.
 */
export async function sessionHasFreshPermission(session: Session, permission: Permission): Promise<boolean> {
  if (!session) return false;
  if (session.userType === 'agent') return agentHasPermission(session.userId, permission);
  return sessionHasPermission(session, permission);
}

/** Route guard for security-sensitive writes where role revocation must apply immediately. */
export async function requireFreshPermission(
  request: NextRequest,
  permission: Permission,
): Promise<AuthCheckResult & { response?: Response }> {
  const session = getSessionFromHeaders(request);
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      requiredPermission: permission,
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    };
  }
  if (!(await sessionHasFreshPermission(session, permission))) {
    return {
      authorized: false,
      session,
      error: `Permission denied: ${permission} required`,
      requiredPermission: permission,
      response: new Response(
        JSON.stringify({ ok: false, error: `Insufficient permissions: ${permission} required`, code: 'FORBIDDEN', required: permission }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    };
  }
  return { authorized: true, session };
}

/**
 * Check if the authenticated agent (from session) has a permission
 * Uses the agent's role-based permissions
 */
export async function requireAgentPermission(
  request: NextRequest, 
  permission: Permission
): Promise<AuthCheckResult & { response?: Response }> {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  // Owner and system have all permissions
  if (session.userType === 'owner' || session.userType === 'system') {
    return { authorized: true, session };
  }

  // Bridge has limited permissions
  if (session.userType === 'bridge') {
    const hasPerm = sessionHasPermission(session, permission);
    if (!hasPerm) {
      return {
        authorized: false,
        session,
        error: `Bridge permission denied: ${permission} required`,
        requiredPermission: permission,
        response: new Response(
          JSON.stringify({ ok: false, error: `Insufficient bridge permissions: ${permission} required`, code: 'FORBIDDEN' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        ),
      };
    }
    return { authorized: true, session };
  }

  // Agent - check via identity resolver (role-based)
  const hasPerm = await agentHasPermission(session.userId, permission);
  if (!hasPerm) {
    return {
      authorized: false,
      session,
      error: `Agent permission denied: ${permission} required`,
      requiredPermission: permission,
      response: new Response(
        JSON.stringify({ ok: false, error: `Insufficient agent permissions: ${permission} required`, code: 'FORBIDDEN' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  return { authorized: true, session };
}

/**
 * Require agent to have ANY of the permissions
 */
export async function requireAgentAnyPermission(
  request: NextRequest, 
  permissions: Permission[]
): Promise<AuthCheckResult & { response?: Response }> {
  const session = getSessionFromHeaders(request);
  
  if (!session) {
    return {
      authorized: false,
      error: 'Authentication required',
      response: new Response(
        JSON.stringify({ ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    };
  }

  if (session.userType === 'owner' || session.userType === 'system') {
    return { authorized: true, session };
  }

  if (session.userType === 'bridge') {
    const hasPerm = sessionHasAnyPermission(session, permissions);
    if (!hasPerm) {
      return {
        authorized: false,
        session,
        error: `Bridge permission denied: one of [${permissions.join(', ')}] required`,
        response: new Response(
          JSON.stringify({ ok: false, error: `Insufficient bridge permissions`, code: 'FORBIDDEN' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        ),
      };
    }
    return { authorized: true, session };
  }

  // Check each permission via identity resolver
  for (const perm of permissions) {
    if (await agentHasPermission(session.userId, perm)) {
      return { authorized: true, session };
    }
  }

  return {
    authorized: false,
    session,
    error: `Agent permission denied: one of [${permissions.join(', ')}] required`,
    response: new Response(
      JSON.stringify({ ok: false, error: `Insufficient agent permissions`, code: 'FORBIDDEN' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    ),
  };
}

// ============================================
// CONVENIENCE: PERMISSION SETS BY ROUTE GROUP
// ============================================

export const RoutePermissions = {
  // Read-only state access
  READ_STATE: [Permission.CAN_READ_STATE],
  
  // Agent management
  MANAGE_AGENTS: [Permission.CAN_MANAGE_AGENTS],
  READ_AGENTS: [Permission.CAN_READ_STATE],
  
  // Discussions & Chat
  MANAGE_DISCUSSIONS: [Permission.CAN_MANAGE_DISCUSSIONS],
  CHAT: [Permission.CAN_MANAGE_DISCUSSIONS],
  
  // Proposals & Approvals
  MANAGE_PROPOSALS: [Permission.CAN_MANAGE_PROPOSALS],
  APPROVE: [Permission.CAN_APPROVE],
  
  // Inbox & Bridge
  READ_INBOX: [Permission.CAN_READ_INBOX],
  MANAGE_BRIDGE: [Permission.CAN_MANAGE_BRIDGE],
  BRIDGE_JOBS: [Permission.CAN_MANAGE_BRIDGE, Permission.CAN_READ_INBOX],
  
  // Settings
  MANAGE_SETTINGS: [Permission.CAN_MANAGE_SETTINGS],
  
  // Autonomous operations
  TRIGGER_AUTONOMOUS: [Permission.CAN_TRIGGER_AUTONOMOUS],
  PROCESS: [Permission.CAN_TRIGGER_AUTONOMOUS],
  INJECT: [Permission.CAN_INJECT, Permission.CAN_PREPARE_INJECTION],
  
  // Debug
  READ_DEBUG: [Permission.CAN_READ_DEBUG],
  
  // Zone/Status management
  MANAGE_ZONES: [Permission.CAN_MANAGE_AGENTS],
  
  // Memories/Events (read)
  READ_ACTIVITIES: [Permission.CAN_READ_STATE],
} as const;