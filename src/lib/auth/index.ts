/**
 * Authentication & Authorization Library
 * 
 * Barrel export for all auth modules.
 * 
 * Usage:
 *   import { requirePermission, Permission, resolveAgentIdentity } from '@/lib/auth';
 */

// Constants (exports ROLE_PERMISSIONS, etc.)
export {
  ROLE_PERMISSIONS,
  SYSTEM_AGENT_IDS,
  LEGACY_AGENT_IDS,
  SPECIAL_IDS,
  KNOWN_AGENT_IDS,
  SESSION_COOKIE_NAME,
  SESSION_HEADER_NAME,
  BRIDGE_TOKEN_HEADER,
  SESSION_DEFAULTS,
  isPublicApiRoute,
  isPublicPageRoute,
  isStaticAsset,
  isApiRoute,
} from './constants';
export type { AgentRole } from './constants';

// Identity Resolution
export * from './identity';

// Permissions & Authorization (adds requirePermission, etc. - Permission re-exported from constants)
export * from './permissions';

// Session Management
export * from './session';

// Bridge Authentication
export * from './bridge';

// ============================================
// CONVENIENCE RE-EXPORTS
// ============================================

// Common permission checks
export {
  requirePermission,
  requireAnyPermission,
  requireAllPermissions,
  requireAuth,
  requireOwner,
  requireAgent,
  requireBridge,
  requireAgentPermission,
  requireAgentAnyPermission,
  RoutePermissions,
} from './permissions';

// Session verification
export {
  verifySession,
  verifyRequestSession,
  getSessionFromHeaders,
  createSession,
  createBridgeSession,
  createSystemSession,
} from './session';
export type { Session } from './session';

// Identity resolution
export {
  resolveAgentIdentity,
  requireCanonicalAgentId,
  getAgentPermissions,
  agentHasPermission,
  getCanonicalAgent,
  getAgentDisplayName,
  isKnownAgentId,
  clearIdentityCache,
} from './identity';

// Bridge
export {
  getBridgeToken,
  verifyBridgeTokenHeader,
  isBridgeRequest,
  invalidateBridgeTokenCache,
} from './bridge';