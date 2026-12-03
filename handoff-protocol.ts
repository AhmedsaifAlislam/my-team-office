/**
 * === السؤال الثاني: بروتوكول التسليم ومنع الحلقات المفرغة ===
 * Handoff Protocol with Deadlock Prevention & Audit Trail
 */

import { createClient } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';

// ============================================
// DATABASE SCHEMA (PostgreSQL)
// ============================================

/*
-- Handoff sessions (tracks entire chain)
CREATE TABLE handoff_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    handoff_id VARCHAR(64) NOT NULL UNIQUE,  -- Human-readable: "HS-2024-001234"
    initiator_agent_id UUID NOT NULL,
    current_holder_agent_id UUID NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',  -- active|completed|escalated|deadlocked
    bounce_count INT NOT NULL DEFAULT 0,
    max_bounces INT NOT NULL DEFAULT 3,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    escalated_to_human BOOLEAN NOT NULL DEFAULT FALSE,
    escalation_reason TEXT,
    metadata JSONB DEFAULT '{}'
);

-- Individual handoff events (append-only audit log)
CREATE TABLE handoff_events (
    id BIGSERIAL PRIMARY KEY,
    handoff_session_id UUID NOT NULL REFERENCES handoff_sessions(id),
    sequence_number INT NOT NULL,  -- 1, 2, 3... within session
    event_type VARCHAR(32) NOT NULL,  -- initiated|transferred|returned|escalated|completed
    from_agent_id UUID NOT NULL,
    to_agent_id UUID,
    payload_hash CHAR(64) NOT NULL,  -- SHA256 of payload
    contract_signed BOOLEAN NOT NULL DEFAULT FALSE,
    contract_version VARCHAR(16) NOT NULL,
    signature_from VARCHAR(128),  -- Agent signature
    signature_to VARCHAR(128),    -- Receiver signature
    bounce_reason TEXT,           -- Only for 'returned' events
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata JSONB DEFAULT '{}',
    UNIQUE (handoff_session_id, sequence_number)
);

-- Immutable audit log (append-only, no UPDATE/DELETE)
CREATE TABLE handoff_audit_log (
    id BIGSERIAL PRIMARY KEY,
    handoff_id VARCHAR(64) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    actor_agent_id UUID,
    details JSONB NOT NULL,
    previous_hash CHAR(64),  -- Hash of previous log entry (chain)
    current_hash CHAR(64) NOT NULL,  -- Hash of this entry
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for fast lookups
CREATE INDEX idx_handoff_sessions_handoff_id ON handoff_sessions(handoff_id);
CREATE INDEX idx_handoff_sessions_status ON handoff_sessions(status);
CREATE INDEX idx_handoff_events_session ON handoff_events(handoff_session_id);
CREATE INDEX idx_handoff_audit_handoff_id ON handoff_audit_log(handoff_id);
*/

// ============================================
// ZOD SCHEMAS (Runtime Validation)
// ============================================

// HandoffContract - mandatory data contract signed by both parties
export const HandoffContractSchema = z.object({
  // Contract identification
  contractVersion: z.literal('1.0'),
  contractId: z.string().uuid(),  // Unique per handoff attempt
  
  // Task specification (what is being handed off)
  task: z.object({
    type: z.enum([
      'analysis', 'implementation', 'review', 'testing', 
      'deployment', 'investigation', 'documentation', 'other'
    ]),
    title: z.string().min(1).max(200),
    description: z.string().min(10).max(5000),
    acceptanceCriteria: z.array(z.string().min(1)).min(1).max(10),
    // Example: ["All tests pass", "No TypeScript errors", "Performance < 200ms"]
    deliverables: z.array(z.string()).min(1).max(20),
    // Example: ["PR #123", "Updated spec doc", "Test report"]
  }),
  
  // Context required by receiver
  context: z.object({
    requiredArtifacts: z.array(z.object({
      type: z.enum(['code', 'document', 'data', 'log', 'configuration']),
      reference: z.string(),  // URI, file path, or artifact ID
      description: z.string(),
    })).max(50),
    environment: z.object({
      runtime: z.string().optional(),  // "node:20", "python:3.11"
      dependencies: z.array(z.string()).optional(),
      secretsRequired: z.array(z.string()).optional(),  // Names only, not values
    }).optional(),
    priorDecisions: z.array(z.string()).optional(),  // References to architectural decisions
  }),
  
  // Constraints & expectations
  constraints: z.object({
    maxDurationMinutes: z.number().int().positive().max(10080).optional(), // 1 week max
    requiredTools: z.array(z.string()).optional(),
    forbiddenActions: z.array(z.string()).optional(),
    qualityGates: z.array(z.string()).optional(),
  }).optional(),
  
  // Signatures (filled at handoff time)
  signatures: z.object({
    sender: z.object({
      agentId: z.string().uuid(),
      timestamp: z.string().datetime(),
      signature: z.string(),  // Cryptographic signature or hash
    }).optional(),
    receiver: z.object({
      agentId: z.string().uuid(),
      timestamp: z.string().datetime(),
      signature: z.string(),
    }).optional(),
  }),
  
  // Metadata
  metadata: z.record(z.unknown()).optional(),
});

export type HandoffContract = z.infer<typeof HandoffContractSchema>;

// HandoffPayload - the actual data being transferred
export const HandoffPayloadSchema = z.object({
  contract: HandoffContractSchema,
  artifacts: z.record(z.unknown()),  // Actual artifact content/references
  senderState: z.record(z.unknown()).optional(),  // Sender's internal state snapshot
});

export type HandoffPayload = z.infer<typeof HandoffPayloadSchema>;

// HandoffEvent - for audit logging
export const HandoffEventSchema = z.object({
  handoffId: z.string(),
  eventType: z.enum([
    'initiated', 'transferred', 'returned', 
    'escalated', 'completed', 'deadlocked'
  ]),
  fromAgentId: z.string().uuid(),
  toAgentId: z.string().uuid().optional(),
  payload: HandoffPayloadSchema.optional(),
  bounceReason: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

export type HandoffEvent = z.infer<typeof HandoffEventSchema>;

// ============================================
// TYPESCRIPT INTERFACES (for compile-time)
// ============================================

export interface HandoffSession {
  id: string;
  handoffId: string;
  initiatorAgentId: string;
  currentHolderAgentId: string;
  status: 'active' | 'completed' | 'escalated' | 'deadlocked';
  bounceCount: number;
  maxBounces: number;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  escalatedToHuman: boolean;
  escalationReason?: string;
  metadata: Record<string, unknown>;
}

export interface SignedContract extends HandoffContract {
  signatures: {
    sender: NonNullable<HandoffContract['signatures']['sender']>;
    receiver: NonNullable<HandoffContract['signatures']['receiver']>;
  };
}

// ============================================
// CRYPTOGRAPHIC UTILITIES
// ============================================

async function hashContent(content: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(content);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function signContent(content: string, agentPrivateKey: CryptoKey): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(content);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', agentPrivateKey, data);
  return Array.from(new Uint8Array(signature))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}

// In production, use proper key management (HSM, KMS, etc.)
async function getAgentKeyPair(agentId: string): Promise<CryptoKeyPair> {
  // This is a placeholder - implement proper key storage
  return crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  );
}

// ============================================
// HANDOFF BROKER - Core Orchestration
// ============================================

export class HandoffBroker {
  private supabase: ReturnType<typeof createClient>;
  private agentRegistry: Map<string, AgentCapability> = new Map();

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.supabase = createClient(supabaseUrl, supabaseKey);
  }

  registerAgent(agentId: string, capability: AgentCapability): void {
    this.agentRegistry.set(agentId, capability);
  }

  /**
   * Execute a handoff with full protocol enforcement
   * Returns the updated session or throws on protocol violation
   */
  async executeHandoff(
    senderId: string,
    receiverId: string,
    payload: HandoffPayload,
    options: ExecuteHandoffOptions = {}
  ): Promise<HandoffSession> {
    // 1. Validate contract
    const contract = payload.contract;
    const validation = HandoffContractSchema.safeParse(contract);
    if (!validation.success) {
      throw new HandoffProtocolError('INVALID_CONTRACT', validation.error.message);
    }

    // 2. Check if this is a new handoff or continuation
    let session: HandoffSession;
    const existingSession = await this.findActiveSessionByContract(contract.contractId);
    
    if (existingSession) {
      // Continuation - validate bounce count
      session = existingSession;
      if (session.bounceCount >= session.maxBounces) {
        await this.escalateToHuman(session, `Max bounces (${session.maxBounces}) exceeded`);
        throw new HandoffProtocolError('MAX_BOUNCES_EXCEEDED', 
          `Handoff ${session.handoffId} exceeded max bounces, escalated to human`);
      }
    } else {
      // New handoff - create session
      session = await this.createHandoffSession(senderId, receiverId, contract);
    }

    // 3. Verify receiver can accept this task
    await this.verifyReceiverCapability(receiverId, contract);

    // 4. Both parties sign the contract
    const signedContract = await this.signContract(contract, senderId, receiverId);
    
    // 5. Record the transfer event
    await this.recordHandoffEvent({
      handoffId: session.handoffId,
      eventType: existingSession ? 'transferred' : 'initiated',
      fromAgentId: senderId,
      toAgentId: receiverId,
      payload: { ...payload, contract: signedContract },
      metadata: { bounceCount: session.bounceCount },
    });

    // 6. Update session state
    session = await this.updateSessionHolder(session.id, receiverId);
    
    // 7. Append to immutable audit log
    await this.appendAuditLog(session.handoffId, 'transferred', senderId, {
      toAgentId: receiverId,
      contractId: contract.contractId,
      bounceCount: session.bounceCount,
    });

    return session;
  }

  /**
   * Receiver returns work to sender (bounce)
   * Increments bounce count, checks for deadlock
   */
  async returnHandoff(
    receiverId: string,
    handoffId: string,
    bounceReason: string,
    returnedPayload?: HandoffPayload
  ): Promise<HandoffSession> {
    const session = await this.getSessionByHandoffId(handoffId);
    
    if (!session) {
      throw new HandoffProtocolError('SESSION_NOT_FOUND', `Handoff ${handoffId} not found`);
    }
    
    if (session.currentHolderAgentId !== receiverId) {
      throw new HandoffProtocolError('NOT_CURRENT_HOLDER', 
        `Agent ${receiverId} is not current holder of ${handoffId}`);
    }

    if (session.status !== 'active') {
      throw new HandoffProtocolError('SESSION_NOT_ACTIVE', 
        `Handoff ${handoffId} is ${session.status}`);
    }

    // Increment bounce count
    const newBounceCount = session.bounceCount + 1;
    
    // Record return event
    await this.recordHandoffEvent({
      handoffId: session.handoffId,
      eventType: 'returned',
      fromAgentId: receiverId,
      toAgentId: session.initiatorAgentId,
      payload: returnedPayload,
      bounceReason,
      metadata: { bounceCount: newBounceCount },
    });

    // Check for deadlock (max bounces reached)
    if (newBounceCount >= session.maxBounces) {
      await this.escalateToHuman(session, 
        `Deadlock detected after ${newBounceCount} bounces. Last reason: ${bounceReason}`);
      
      await this.appendAuditLog(session.handoffId, 'deadlocked', receiverId, {
        bounceCount: newBounceCount,
        lastBounceReason: bounceReason,
        escalated: true,
      });
      
      throw new HandoffProtocolError('DEADLOCK_ESCALATED', 
        `Handoff ${handoffId} deadlocked after ${newBounceCount} bounces, escalated to human`);
    }

    // Update session
    session = await this.updateSessionBounceCount(session.id, newBounceCount);
    
    // Transfer back to initiator (or designated fallback)
    const fallbackAgentId = options.fallbackAgentId ?? session.initiatorAgentId;
    session = await this.executeHandoff(receiverId, fallbackAgentId, 
      returnedPayload ?? { contract: session.metadata.contract as HandoffContract, artifacts: {} },
      { isBounce: true }
    );

    return session;
  }

  /**
   * Complete a handoff successfully
   */
  async completeHandoff(
    holderId: string,
    handoffId: string,
    completionArtifacts: Record<string, unknown>
  ): Promise<HandoffSession> {
    const session = await this.getSessionByHandoffId(handoffId);
    
    if (!session || session.currentHolderAgentId !== holderId) {
      throw new HandoffProtocolError('INVALID_COMPLETION', 'Not current holder or session not found');
    }

    await this.recordHandoffEvent({
      handoffId: session.handoffId,
      eventType: 'completed',
      fromAgentId: holderId,
      toAgentId: session.initiatorAgentId,
      payload: { 
        contract: session.metadata.contract as HandoffContract,
        artifacts: completionArtifacts 
      },
      metadata: { finalBounceCount: session.bounceCount },
    });

    session = await this.updateSessionStatus(session.id, 'completed');
    
    await this.appendAuditLog(session.handoffId, 'completed', holderId, {
      artifacts: Object.keys(completionArtifacts),
      totalBounces: session.bounceCount,
    });

    return session;
  }

  /**
   * Escalate to human supervisor
   */
  private async escalateToHuman(session: HandoffSession, reason: string): Promise<void> {
    await this.supabase
      .from('handoff_sessions')
      .update({
        status: 'escalated',
        escalated_to_human: true,
        escalation_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq('id', session.id);

    // Notify human (webhook, email, Slack, etc.)
    await this.notifyHumanSupervisor(session, reason);
  }

  private async notifyHumanSupervisor(session: HandoffSession, reason: string): Promise<void> {
    // Implement your notification: Slack, email, PagerDuty, etc.
    console.log(`🚨 HANDOFF ESCALATED: ${session.handoffId} - ${reason}`);
  }

  // --- Database Operations ---

  private async createHandoffSession(
    initiatorId: string,
    initialHolderId: string,
    contract: HandoffContract
  ): Promise<HandoffSession> {
    const handoffId = `HS-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${uuidv4().slice(0,6).toUpperCase()}`;
    
    const { data, error } = await this.supabase
      .from('handoff_sessions')
      .insert({
        handoff_id: handoffId,
        initiator_agent_id: initiatorId,
        current_holder_agent_id: initialHolderId,
        status: 'active',
        bounce_count: 0,
        max_bounces: 3,
        metadata: { contract },
      })
      .select()
      .single();

    if (error) throw new Error(`Session creation failed: ${error.message}`);
    return this.mapSession(data);
  }

  private async findActiveSessionByContract(contractId: string): Promise<HandoffSession | null> {
    const { data, error } = await this.supabase
      .from('handoff_sessions')
      .select('*')
      .eq('metadata->contract->>contractId', contractId)
      .in('status', ['active'])
      .maybeSingle();

    if (error) throw new Error(`Session lookup failed: ${error.message}`);
    return data ? this.mapSession(data) : null;
  }

  private async getSessionByHandoffId(handoffId: string): Promise<HandoffSession | null> {
    const { data, error } = await this.supabase
      .from('handoff_sessions')
      .select('*')
      .eq('handoff_id', handoffId)
      .maybeSingle();

    if (error) throw new Error(`Session lookup failed: ${error.message}`);
    return data ? this.mapSession(data) : null;
  }

  private async updateSessionHolder(sessionId: string, newHolderId: string): Promise<HandoffSession> {
    const { data, error } = await this.supabase
      .from('handoff_sessions')
      .update({ current_holder_agent_id: newHolderId, updated_at: new Date().toISOString() })
      .eq('id', sessionId)
      .select()
      .single();

    if (error) throw new Error(`Session update failed: ${error.message}`);
    return this.mapSession(data);
  }

  private async updateSessionBounceCount(sessionId: string, bounceCount: number): Promise<HandoffSession> {
    const { data, error } = await this.supabase
      .from('handoff_sessions')
      .update({ bounce_count: bounceCount, updated_at: new Date().toISOString() })
      .eq('id', sessionId)
      .select()
      .single();

    if (error) throw new Error(`Bounce count update failed: ${error.message}`);
    return this.mapSession(data);
  }

  private async updateSessionStatus(sessionId: string, status: HandoffSession['status']): Promise<HandoffSession> {
    const updates: Record<string, unknown> = { 
      status, 
      updated_at: new Date().toISOString() 
    };
    if (status === 'completed') updates.completed_at = new Date().toISOString();

    const { data, error } = await this.supabase
      .from('handoff_sessions')
      .update(updates)
      .eq('id', sessionId)
      .select()
      .single();

    if (error) throw new Error(`Status update failed: ${error.message}`);
    return this.mapSession(data);
  }

  private async recordHandoffEvent(event: HandoffEvent): Promise<void> {
    // Get session ID
    const { data: session } = await this.supabase
      .from('handoff_sessions')
      .select('id')
      .eq('handoff_id', event.handoffId)
      .single();

    // Get next sequence number
    const { data: lastEvent } = await this.supabase
      .from('handoff_events')
      .select('sequence_number')
      .eq('handoff_session_id', session.id)
      .order('sequence_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const sequenceNumber = (lastEvent?.sequence_number ?? 0) + 1;
    const payloadHash = event.payload ? await hashContent(JSON.stringify(event.payload)) : 'empty';

    const { error } = await this.supabase
      .from('handoff_events')
      .insert({
        handoff_session_id: session.id,
        sequence_number: sequenceNumber,
        event_type: event.eventType,
        from_agent_id: event.fromAgentId,
        to_agent_id: event.toAgentId,
        payload_hash: payloadHash,
        contract_signed: !!event.payload?.contract.signatures.sender && !!event.payload?.contract.signatures.receiver,
        contract_version: event.payload?.contract.contractVersion ?? '1.0',
        signature_from: event.payload?.contract.signatures.sender?.signature,
        signature_to: event.payload?.contract.signatures.receiver?.signature,
        bounce_reason: event.bounceReason,
        metadata: event.metadata,
      });

    if (error) throw new Error(`Event recording failed: ${error.message}`);
  }

  private async appendAuditLog(
    handoffId: string,
    eventType: string,
    actorAgentId: string,
    details: Record<string, unknown>
  ): Promise<void> {
    // Get previous hash for chaining
    const { data: lastEntry } = await this.supabase
      .from('handoff_audit_log')
      .select('current_hash')
      .eq('handoff_id', handoffId)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();

    const previousHash = lastEntry?.current_hash ?? 'genesis';
    const entryContent = JSON.stringify({ handoffId, eventType, actorAgentId, details, previousHash, timestamp: new Date().toISOString() });
    const currentHash = await hashContent(entryContent);

    const { error } = await this.supabase
      .from('handoff_audit_log')
      .insert({
        handoff_id: handoffId,
        event_type: eventType,
        actor_agent_id: actorAgentId,
        details,
        previous_hash: previousHash,
        current_hash: currentHash,
      });

    if (error) throw new Error(`Audit log failed: ${error.message}`);
  }

  private async signContract(
    contract: HandoffContract,
    senderId: string,
    receiverId: string
  ): Promise<SignedContract> {
    const contractCopy = JSON.parse(JSON.stringify(contract));
    const contractString = JSON.stringify(contractCopy);
    
    // In production: use proper agent key management
    const senderKey = await getAgentKeyPair(senderId);
    const receiverKey = await getAgentKeyPair(receiverId);
    
    const senderSig = await signContent(contractString, senderKey.privateKey);
    const receiverSig = await signContent(contractString, receiverKey.privateKey);

    contractCopy.signatures = {
      sender: { agentId: senderId, timestamp: new Date().toISOString(), signature: senderSig },
      receiver: { agentId: receiverId, timestamp: new Date().toISOString(), signature: receiverSig },
    };

    return contractCopy as SignedContract;
  }

  private async verifyReceiverCapability(receiverId: string, contract: HandoffContract): Promise<void> {
    const capability = this.agentRegistry.get(receiverId);
    if (!capability) {
      throw new HandoffProtocolError('UNKNOWN_RECEIVER', `Agent ${receiverId} not registered`);
    }

    // Check required tools
    const requiredTools = contract.constraints?.requiredTools ?? [];
    for (const tool of requiredTools) {
      if (!capability.tools.includes(tool)) {
        throw new HandoffProtocolError('MISSING_TOOL', 
          `Receiver ${receiverId} lacks required tool: ${tool}`);
      }
    }

    // Check forbidden actions
    const forbidden = contract.constraints?.forbiddenActions ?? [];
    for (const action of forbidden) {
      if (capability.forbiddenActions.includes(action)) {
        throw new HandoffProtocolError('FORBIDDEN_ACTION', 
          `Receiver ${receiverId} cannot perform forbidden action: ${action}`);
      }
    }
  }

  private mapSession(row: Record<string, unknown>): HandoffSession {
    return {
      id: row.id as string,
      handoffId: row.handoff_id as string,
      initiatorAgentId: row.initiator_agent_id as string,
      currentHolderAgentId: row.current_holder_agent_id as string,
      status: row.status as HandoffSession['status'],
      bounceCount: row.bounce_count as number,
      maxBounces: row.max_bounces as number,
      createdAt: new Date(row.created_at as string),
      updatedAt: new Date(row.updated_at as string),
      completedAt: row.completed_at ? new Date(row.completed_at as string) : undefined,
      escalatedToHuman: row.escalated_to_human as boolean,
      escalationReason: row.escalation_reason as string | undefined,
      metadata: row.metadata as Record<string, unknown>,
    };
  }
}

// ============================================
// SUPPORTING TYPES & ERRORS
// ============================================

interface AgentCapability {
  agentId: string;
  tools: string[];
  forbiddenActions: string[];
  maxConcurrentHandoffs: number;
}

interface ExecuteHandoffOptions {
  isBounce?: boolean;
  fallbackAgentId?: string;
}

export class HandoffProtocolError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'HandoffProtocolError';
  }
}

// ============================================
// USAGE EXAMPLE
// ============================================

/*
const broker = new HandoffBroker(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!);

// Register agent capabilities
broker.registerAgent('agent-analyst-001', {
  agentId: 'agent-analyst-001',
  tools: ['sql', 'python', 'jupyter', 'dbt'],
  forbiddenActions: ['deploy', 'merge_pr', 'access_production_secrets'],
  maxConcurrentHandoffs: 3,
});

broker.registerAgent('agent-dev-002', {
  agentId: 'agent-dev-002',
  tools: ['typescript', 'jest', 'docker', 'kubernetes', 'github'],
  forbiddenActions: ['access_payment_secrets', 'modify_infra'],
  maxConcurrentHandoffs: 5,
});

// Analyst hands off to Developer
const contract: HandoffContract = {
  contractVersion: '1.0',
  contractId: uuidv4(),
  task: {
    type: 'implementation',
    title: 'Implement Stripe webhook idempotency',
    description: 'Add idempotency key handling to /webhooks/stripe endpoint to prevent duplicate charge processing.',
    acceptanceCriteria: [
      'Idempotency key extracted from Stripe-Signature header',
      'Keys stored in Redis with 24h TTL',
      'Duplicate requests return 200 with cached response',
      'All existing tests pass',
    ],
    deliverables: ['PR with implementation', 'Updated API docs', 'Test cases'],
  },
  context: {
    requiredArtifacts: [
      { type: 'code', reference: 'src/routes/webhooks/stripe.ts', description: 'Current webhook handler' },
      { type: 'document', reference: 'docs/architecture/payment-flow.md', description: 'Payment flow architecture' },
    ],
    environment: { runtime: 'node:20', dependencies: ['stripe', 'ioredis'] },
  },
  constraints: {
    maxDurationMinutes: 480,
    requiredTools: ['typescript', 'jest', 'docker'],
    qualityGates: ['typescript-strict', 'test-coverage-80', 'no-console-log'],
  },
  signatures: {},
  metadata: { priority: 'high', requestedBy: 'agent-analyst-001' },
};

const payload: HandoffPayload = {
  contract,
  artifacts: {
    'src/routes/webhooks/stripe.ts': '// current implementation...',
    'docs/architecture/payment-flow.md': '# Payment Flow...',
  },
};

try {
  const session = await broker.executeHandoff('agent-analyst-001', 'agent-dev-002', payload);
  console.log('Handoff initiated:', session.handoffId);
  
  // Later: Developer returns with "insufficient information"
  // await broker.returnHandoff('agent-dev-002', session.handoffId, 'Missing Redis connection config');
  
  // Or: Developer completes
  // await broker.completeHandoff('agent-dev-002', session.handoffId, { 
  //   prUrl: 'https://github.com/org/repo/pull/123',
  //   testResults: 'all-passed',
  // });
} catch (e) {
  if (e instanceof HandoffProtocolError) {
    console.error(`Protocol error [${e.code}]:`, e.message);
  } else throw e;
}
*/