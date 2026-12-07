/**
 * Session Verification & Management
 * 
 * Handles multiple authentication strategies:
 * 1. Bearer token (Authorization header) - for API clients
 * 2. Cookie (auth-session) - for browser sessions
 * 3. Bridge token (x-bridge-token header) - for extension
 * 
 * All sessions are cryptographically signed, not just static values.
 * Edge-compatible (no static or dynamic imports of database or Node modules).
 */

import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import {
  SESSION_COOKIE_NAME,
  SESSION_HEADER_NAME,
  BRIDGE_TOKEN_HEADER,
  SESSION_DEFAULTS,
  AgentRole,
  Permission,
  ROLE_PERMISSIONS,
} from './constants';

// ============================================
// TYPES
// ============================================

export interface Session extends JWTPayload {
  userId: string;           // Canonical agent ID or 'owner'
  agentId?: string;         // Alias for userId to maintain compatibility
  userType: 'agent' | 'owner' | 'bridge' | 'system';
  permissions: Permission[];
  role: AgentRole;
  issuedAt: number;
  expiresAt: number;
}

export interface SessionVerificationResult {
  valid: boolean;
  session?: Session;
  error?: string;
}

// ============================================
// SECRET MANAGEMENT
// ============================================

function getSessionSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    // In development, use a deterministic secret for consistency
    if (process.env.NODE_ENV === 'development') {
      return new TextEncoder().encode('dev-session-secret-change-in-production-min-32-chars');
    }
    throw new Error('SESSION_SECRET environment variable is required in production');
  }
  if (secret.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters');
  }
  return new TextEncoder().encode(secret);
}

// ============================================
// SESSION CREATION
// ============================================

/**
 * Create a new session for an authenticated user/agent
 */
export async function createSession(
  userId: string,
  userType: 'agent' | 'owner' | 'system' | 'bridge',
  customPermissions?: Permission[],
  customRole?: AgentRole
): Promise<string> {
  const role = customRole || (userType === 'owner' ? 'owner' : userType === 'bridge' ? 'bridge' : 'ops_manager');
  const permissions = customPermissions || ROLE_PERMISSIONS[role] || [];

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + SESSION_DEFAULTS.MAX_AGE_SECONDS;

  const payload: Session = {
    userId,
    agentId: userId,
    userType,
    permissions,
    role,
    issuedAt: now,
    expiresAt,
  };

  const token = await new SignJWT(payload as unknown as JWTPayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(now)
    .setExpirationTime(expiresAt)
    .sign(getSessionSecret());

  return token;
}

/**
 * Create a bridge session (for extension)
 */
export async function createBridgeSession(): Promise<string> {
  return createSession('bridge', 'bridge', ROLE_PERMISSIONS.bridge, 'bridge');
}

/**
 * Create a system session (for internal processes)
 */
export async function createSystemSession(): Promise<string> {
  return createSession('system', 'system', ROLE_PERMISSIONS.system, 'system');
}

// ============================================
// SESSION VERIFICATION
// ============================================

/**
 * Verify a JWT session token
 */
export async function verifySessionToken(token: string): Promise<SessionVerificationResult> {
  try {
    const { payload } = await jwtVerify(token, getSessionSecret());
    
    // Check expiration
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) {
      return { valid: false, error: 'Session expired' };
    }

    // Validate required fields
    if (!payload.userId || !payload.userType || !payload.permissions) {
      return { valid: false, error: 'Invalid session payload' };
    }

    const session: Session = {
      userId: payload.userId as string,
      agentId: payload.userId as string,
      userType: payload.userType as Session['userType'],
      permissions: payload.permissions as Permission[],
      role: payload.role as AgentRole,
      issuedAt: payload.issuedAt as number,
      expiresAt: payload.expiresAt as number,
    };

    return { valid: true, session };
  } catch {
    return { valid: false, error: 'Invalid session token' };
  }
}

/**
 * Verify bridge token (x-bridge-token header)
 */
export async function verifyBridgeToken(token: string): Promise<SessionVerificationResult> {
  const expectedEnvToken = process.env.BRIDGE_TOKEN;
  if (expectedEnvToken && expectedEnvToken.trim() && token === expectedEnvToken.trim()) {
    const sessionToken = await createBridgeSession();
    const { valid, session, error } = await verifySessionToken(sessionToken);
    if (valid && session) {
      return { valid: true, session };
    }
  }

  return { valid: false, error: 'Invalid bridge token' };
}

// ============================================
// REQUEST-BASED VERIFICATION
// ============================================

/**
 * Extract and verify session from request (cookie or bearer)
 * Works in both API routes (using next/headers cookies) and middleware (using request headers)
 */
export async function verifyRequestSession(request: NextRequest, useMiddlewareCookie = false): Promise<SessionVerificationResult> {
  console.log('[DEBUG] Auth header:', request.headers.get('authorization'));
  const cookieHeader = request.headers.get('cookie');
  console.log('[DEBUG] Cookie header:', cookieHeader);
  if (cookieHeader) {
     console.log('[DEBUG] Searching for:', `${SESSION_COOKIE_NAME}=`);
  }
  // Priority 1: Authorization header (Bearer token)
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    return verifySessionToken(token);
  }

  // Priority 2: Cookie
  let cookieToken: string | undefined;
  
  if (useMiddlewareCookie) {
    // In middleware: extract from Cookie header directly
    const cookieHeader = request.headers.get('cookie');
    if (cookieHeader) {
      const match = cookieHeader.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
      cookieToken = match?.[1];
    }
  } else {
    // In API routes: use next/headers cookies()
    const cookieStore = await cookies();
    cookieToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }
  
  if (cookieToken) {
    return verifySessionToken(cookieToken);
  }

  // Priority 3: Bridge token header
  const bridgeToken = request.headers.get(BRIDGE_TOKEN_HEADER);
  if (bridgeToken) {
    return verifyBridgeToken(bridgeToken);
  }

  return { valid: false, error: 'No session found' };
}

/**
 * Get session from request headers (set by middleware)
 * This is the FAST PATH - middleware already verified and attached session
 */
export function getSessionFromHeaders(request: NextRequest): Session | null {
  const sessionHeader = request.headers.get('x-session-user');
  const permissionsHeader = request.headers.get('x-session-permissions');
  
  if (!sessionHeader || !permissionsHeader) {
    return null;
  }

  try {
    const session = JSON.parse(sessionHeader) as Session;
    const permissions = JSON.parse(permissionsHeader) as Permission[];
    
    // Verify permissions match
    if (JSON.stringify(session.permissions) !== JSON.stringify(permissions)) {
      return null;
    }

    // Check expiration
    const now = Math.floor(Date.now() / 1000);
    if (session.expiresAt && session.expiresAt < now) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

/**
 * Unified session verification (used by middleware)
 */
export async function verifySession(request: NextRequest): Promise<Session | null> {
  const result = await verifyRequestSession(request);
  return result.valid && result.session ? result.session : null;
}

// ============================================
// COOKIE MANAGEMENT
// ============================================

/**
 * Set session cookie on response
 */
export function setSessionCookie(response: Response, token: string): void {
  // Placeholder
}

/**
 * Set session cookie using NextResponse
 */
export function setSessionCookieOnNextResponse(
  response: ReturnType<typeof Response.json>,
  token: string
): void {
  (response as any).cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_DEFAULTS.MAX_AGE_SECONDS,
    path: '/',
  });
}

/**
 * Clear session cookie
 */
export function clearSessionCookie(
  response: ReturnType<typeof Response.json>
): void {
  (response as any).cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  });
}

// ============================================
// SESSION REFRESH
// ============================================

/**
 * Check if session should be refreshed (near expiry)
 */
export function shouldRefreshSession(session: Session): boolean {
  const now = Math.floor(Date.now() / 1000);
  const timeUntilExpiry = session.expiresAt - now;
  return timeUntilExpiry < SESSION_DEFAULTS.RENEWAL_THRESHOLD_SECONDS;
}

/**
 * Refresh a session (create new token with extended expiry)
 */
export async function refreshSession(session: Session): Promise<string> {
  return createSession(session.userId, session.userType, session.permissions, session.role);
}
