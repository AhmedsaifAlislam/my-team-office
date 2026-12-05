/**
 * Bridge Token Validation
 * 
 * Handles authentication for the browser extension (El Araby Bridge).
 * Uses a shared secret token validated via x-bridge-token header.
 */

import { NextRequest } from 'next/server';
import { getBridgeToken as getBridgeTokenFromDb } from '@/db';
import { Session, SessionVerificationResult } from './session';
import { ROLE_PERMISSIONS, AgentRole } from './constants';

// ============================================
// BRIDGE TOKEN MANAGEMENT
// ============================================

let cachedBridgeToken: string | null = null;
let cacheTime = 0;
const CACHE_TTL_MS = 60_000; // 1 minute

/**
 * Get the current bridge token (with caching)
 */
export async function getBridgeToken(): Promise<string> {
  const now = Date.now();
  if (cachedBridgeToken && now - cacheTime < CACHE_TTL_MS) {
    return cachedBridgeToken;
  }

  // Get from database/settings
  const token = await getBridgeTokenFromDb();
  cachedBridgeToken = token;
  cacheTime = now;
  return token;
}

/**
 * Invalidate bridge token cache (call after token rotation)
 */
export function invalidateBridgeTokenCache(): void {
  cachedBridgeToken = null;
  cacheTime = 0;
}

/**
 * Verify a bridge token from request header
 */
export async function verifyBridgeTokenHeader(request: NextRequest): Promise<SessionVerificationResult> {
  const providedToken = request.headers.get('x-bridge-token');
  const expectedToken = await getBridgeToken();

  if (!expectedToken) {
    return { valid: false, error: 'Bridge token not configured on server' };
  }

  if (!providedToken) {
    return { valid: false, error: 'Missing x-bridge-token header' };
  }

  // Constant-time comparison to prevent timing attacks
  if (!constantTimeEquals(providedToken, expectedToken)) {
    return { valid: false, error: 'Invalid bridge token' };
  }

  // Create a bridge session
  const session: Session = {
    userId: 'bridge',
    userType: 'bridge',
    permissions: ROLE_PERMISSIONS.bridge,
    role: 'bridge' as AgentRole,
    issuedAt: Math.floor(Date.now() / 1000),
    expiresAt: Math.floor(Date.now() / 1000) + 3600, // 1 hour
  };

  return { valid: true, session };
}

/**
 * Constant-time string comparison to prevent timing attacks
 */
function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * Generate a new bridge token
 */
export function generateBridgeToken(): string {
  const crypto = require('crypto');
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Check if request is from bridge (has valid bridge token)
 */
export async function isBridgeRequest(request: NextRequest): Promise<boolean> {
  const result = await verifyBridgeTokenHeader(request);
  return result.valid;
}

// ============================================
// BRIDGE SESSION CREATION (for JWT compatibility)
// ============================================

/**
 * Create a JWT session token for bridge (compatible with session.ts)
 */
export async function createBridgeSessionToken(): Promise<string> {
  // This is a simplified version - in production, use the session.ts createBridgeSession
  // which uses jose for proper JWT signing
  const payload = {
    userId: 'bridge',
    userType: 'bridge',
    permissions: ROLE_PERMISSIONS.bridge,
    role: 'bridge',
    issuedAt: Math.floor(Date.now() / 1000),
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };
  
  // Note: This returns a plain object for middleware attachment
  // Actual JWT signing happens in session.ts
  return JSON.stringify(payload);
}