/**
 * Comprehensive Test Suite for P0 Security & Identity
 * Runs real logic tests for authentication, session tokens, permissions, and identity resolution.
 * Executed via: npx tsx scripts/test-auth.ts
 */

import { strict as assert } from 'assert';
import { 
  Permission, 
  ALL_PERMISSIONS, 
  ROLE_PERMISSIONS, 
  SPECIAL_IDS, 
  SYSTEM_AGENT_IDS, 
  LEGACY_AGENT_IDS 
} from '../src/lib/auth/constants';
import { 
  createSession, 
  verifySessionToken, 
  createBridgeSession, 
  createSystemSession 
} from '../src/lib/auth/session';
import { resolveAgentIdentity, isLegacyAgentId } from '../src/lib/auth/identity';

async function runTests() {
  console.log('🔒 Starting P0 Security & Identity Test Suite...\n');

  // Set test environment secret
  process.env.SESSION_SECRET = 'test-session-secret-min-32-chars-long-string-here';
  process.env.BRIDGE_TOKEN = 'test-bridge-token-12345';

  // ==========================================
  // Test 1: Permissions & Constants
  // ==========================================
  console.log('Test 1: Verifying Permission Matrix & Roles...');
  assert.equal(ALL_PERMISSIONS.length >= 12, true, 'Must have at least 12 distinct permissions');
  assert.ok(Permission.CAN_INJECT, 'CAN_INJECT permission must exist');
  assert.ok(Permission.CAN_MANAGE_SETTINGS, 'CAN_MANAGE_SETTINGS permission must exist');
  assert.ok(Permission.CAN_READ_DEBUG, 'CAN_READ_DEBUG permission must exist');

  // Owner must have all permissions (wildcard or full list)
  const ownerPerms = ROLE_PERMISSIONS.owner;
  assert.ok(ownerPerms.includes('*' as Permission) || ownerPerms.length === ALL_PERMISSIONS.length, 'Owner must have all permissions');
  console.log('✓ Permission Matrix verified successfully.');

  // ==========================================
  // Test 2: JWT Session Creation & Verification
  // ==========================================
  console.log('\nTest 2: Verifying Cryptographic Session Lifecycle...');
  
  // Create owner session
  const ownerToken = await createSession(SPECIAL_IDS.OWNER, 'owner');
  assert.ok(typeof ownerToken === 'string' && ownerToken.length > 20, 'Session token must be generated');

  // Verify owner session
  const verifyOwnerResult = await verifySessionToken(ownerToken);
  assert.equal(verifyOwnerResult.valid, true, 'Owner session must be valid');
  assert.equal(verifyOwnerResult.session?.userId, SPECIAL_IDS.OWNER);
  assert.equal(verifyOwnerResult.session?.userType, 'owner');
  assert.equal(verifyOwnerResult.session?.role, 'owner');

  // Create bridge session
  const bridgeToken = await createBridgeSession();
  const verifyBridgeResult = await verifySessionToken(bridgeToken);
  assert.equal(verifyBridgeResult.valid, true, 'Bridge session must be valid');
  assert.equal(verifyBridgeResult.session?.userType, 'bridge');

  // Create system session
  const systemToken = await createSystemSession();
  const verifySystemResult = await verifySessionToken(systemToken);
  assert.equal(verifySystemResult.valid, true, 'System session must be valid');
  assert.equal(verifySystemResult.session?.userType, 'system');

  // Test tampered token rejection
  const tamperedToken = ownerToken + 'tampered';
  const verifyTampered = await verifySessionToken(tamperedToken);
  assert.equal(verifyTampered.valid, false, 'Tampered token must be rejected');
  console.log('✓ JWT Session lifecycle verified successfully.');

  // ==========================================
  // Test 3: Legacy Agent Identity Adapter
  // ==========================================
  console.log('\nTest 3: Verifying Canonical Identity & Legacy Adapter...');
  
  assert.equal(isLegacyAgentId(LEGACY_AGENT_IDS.NOUR), true, 'agent-nour is a legacy ID');
  assert.equal(isLegacyAgentId(LEGACY_AGENT_IDS.KHALIFA), true, 'agent-khalifa is a legacy ID');

  // Resolve special owner identity
  const resolvedOwner = await resolveAgentIdentity(SPECIAL_IDS.OWNER);
  assert.notEqual(resolvedOwner, null);
  assert.equal(resolvedOwner?.role, 'owner');
  assert.equal(resolvedOwner?.isOwner, true);

  // Resolve system ops identity
  const resolvedOps = await resolveAgentIdentity(SYSTEM_AGENT_IDS.OPS);
  assert.notEqual(resolvedOps, null);
  assert.equal(resolvedOps?.canonicalId, SYSTEM_AGENT_IDS.OPS);

  console.log('✓ Identity resolver & legacy adapter verified successfully.');

  console.log('\n🎉 ALL SECURITY & IDENTITY TESTS PASSED SUCCESSFULLY! (0 failures)');
}

runTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
