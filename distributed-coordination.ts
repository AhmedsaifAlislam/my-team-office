/**
 * === السؤال الرابع: التنسيق الموزع دون منسق مركزي ===
 * Leaderless Coordination with Intent Broadcast, Conflict Detection, Leases
 * Integrates with: Context Retrieval, Handoff Protocol, Capability Sandbox
 */

import { createClient } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { EventEmitter } from 'events';
import * as crypto from 'crypto';

// ============================================
// DATABASE SCHEMA (PostgreSQL with Advisory Locks + Event Sourcing)
// ============================================

/*
-- World State (Event Sourced - append only)
CREATE TABLE world_state_events (
    id BIGSERIAL PRIMARY KEY,
    event_id UUID NOT NULL DEFAULT gen_random_uuid(),
    event_type VARCHAR(64) NOT NULL,  -- intent_broadcast | intent_withdrawn | intent_completed | conflict_resolved | lease_acquired | lease_released | lease_expired
    agent_id UUID NOT NULL,
    payload JSONB NOT NULL,
    vector_clock JSONB NOT NULL,  -- { agentId: sequence } for causal ordering
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Tamper evidence
    previous_hash CHAR(64),
    current_hash CHAR(64) NOT NULL
);

-- Current World State Materialized View (for fast reads)
CREATE TABLE world_state_current (
    resource_id VARCHAR(256) PRIMARY KEY,  -- e.g., "api/users", "db/schema/users"
    resource_type VARCHAR(64) NOT NULL,    -- api | database | file | service | configuration
    owner_agent_id UUID,                   -- Agent with ownership
    current_version VARCHAR(64),           -- Current contract/schema version
    status VARCHAR(32) NOT NULL DEFAULT 'stable',  -- stable | modifying | locked | deprecated
    metadata JSONB DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by UUID NOT NULL
);

-- Intent Broadcasts (Active intents)
CREATE TABLE intent_broadcasts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    intent_id VARCHAR(64) NOT NULL UNIQUE,  -- Human readable: "INT-2024-001234"
    agent_id UUID NOT NULL,
    action_type VARCHAR(32) NOT NULL,       -- create | modify | delete | read | test | deploy
    target_resource VARCHAR(256) NOT NULL,  -- Resource identifier
    resource_type VARCHAR(64) NOT NULL,
    estimated_completion TIMESTAMPTZ NOT NULL,
    dependencies UUID[],                    -- Other intent_ids this depends on
    priority SMALLINT NOT NULL DEFAULT 5,   -- 1=highest, 10=lowest
    status VARCHAR(32) NOT NULL DEFAULT 'announced',  -- announced | waiting | executing | completed | aborted | superseded
    lease_id UUID,                          -- Associated lease if acquired
    payload JSONB NOT NULL,                 -- Full intent details
    vector_clock JSONB NOT NULL,            -- Causal context
    announced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    aborted_reason TEXT
);

-- Conflict Detection Results
CREATE TABLE conflict_detections (
    id BIGSERIAL PRIMARY KEY,
    detection_id UUID NOT NULL DEFAULT gen_random_uuid(),
    new_intent_id UUID NOT NULL REFERENCES intent_broadcasts(id),
    conflicting_intent_ids UUID[] NOT NULL,
    conflict_type VARCHAR(32) NOT NULL,     -- resource_write_write | resource_read_write | dependency_cycle | ownership_violation | contract_breaking
    severity VARCHAR(16) NOT NULL,          -- critical | high | medium | low
    resolution VARCHAR(16) NOT NULL,        -- proceed | wait | abort | escalate
    resolution_reason TEXT NOT NULL,
    resolved_by VARCHAR(32) NOT NULL,       -- deterministic_rule | human | lease_timeout
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Leases (Short-lived locks with TTL)
CREATE TABLE leases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lease_id VARCHAR(64) NOT NULL UNIQUE,   -- Human readable: "LEASE-2024-001234"
    intent_id UUID NOT NULL REFERENCES intent_broadcasts(id),
    agent_id UUID NOT NULL,
    resource_id VARCHAR(256) NOT NULL,
    resource_type VARCHAR(64) NOT NULL,
    lease_type VARCHAR(16) NOT NULL,        -- exclusive | shared | intent
    ttl_seconds INT NOT NULL DEFAULT 300,   -- 5 minutes default
    acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    renewed_count INT NOT NULL DEFAULT 0,
    max_renewals INT NOT NULL DEFAULT 3,
    status VARCHAR(16) NOT NULL DEFAULT 'active',  -- active | expired | released | revoked
    metadata JSONB DEFAULT '{}'
);

-- Agent Ownership Registry
CREATE TABLE resource_ownership (
    resource_id VARCHAR(256) PRIMARY KEY,
    resource_type VARCHAR(64) NOT NULL,
    owner_agent_id UUID NOT NULL,
    ownership_type VARCHAR(32) NOT NULL,    -- exclusive | primary | contributor
    established_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    established_by UUID NOT NULL,           -- Human or system that granted ownership
    metadata JSONB DEFAULT '{}'
);

-- Network Partition Tracking
CREATE TABLE agent_connectivity (
    agent_id UUID PRIMARY KEY,
    last_heartbeat TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(16) NOT NULL DEFAULT 'connected',  -- connected | partitioned | offline
    partition_detected_at TIMESTAMPTZ,
    partition_reason TEXT,
    world_state_version JSONB,              -- Last known vector clock
    pending_intents UUID[] DEFAULT '{}',
    metadata JSONB DEFAULT '{}'
);

-- Indexes
CREATE INDEX idx_intent_broadcasts_resource ON intent_broadcasts(target_resource, status);
CREATE INDEX idx_intent_broadcasts_agent ON intent_broadcasts(agent_id, status);
CREATE INDEX idx_leases_resource ON leases(resource_id, status);
CREATE INDEX idx_leases_expires ON leases(expires_at) WHERE status = 'active';
CREATE INDEX idx_conflict_detections_new_intent ON conflict_detections(new_intent_id);
CREATE INDEX idx_world_state_events_agent ON world_state_events(agent_id, timestamp DESC);
CREATE INDEX idx_agent_connectivity_status ON agent_connectivity(status);
*/

// ============================================
// TYPES & SCHEMAS
// ============================================

export const ActionTypeSchema = z.enum([
  'create', 'modify', 'delete', 'read', 'test', 'deploy', 'migrate', 'configure'
]);

export const ResourceTypeSchema = z.enum([
  'api', 'database', 'file', 'service', 'configuration', 'infrastructure', 'documentation'
]);

export const IntentStatusSchema = z.enum([
  'announced', 'waiting', 'executing', 'completed', 'aborted', 'superseded'
]);

export const ConflictTypeSchema = z.enum([
  'resource_write_write', 'resource_read_write', 'dependency_cycle',
  'ownership_violation', 'contract_breaking', 'lease_conflict'
]);

export const ConflictSeveritySchema = z.enum(['critical', 'high', 'medium', 'low']);
export const ResolutionSchema = z.enum(['proceed', 'wait', 'abort', 'escalate']);
export const LeaseTypeSchema = z.enum(['exclusive', 'shared', 'intent']);
export const LeaseStatusSchema = z.enum(['active', 'expired', 'released', 'revoked']);

// Vector Clock for causal ordering
export const VectorClockSchema = z.record(z.string(), z.number().int().nonnegative());
export type VectorClock = z.infer<typeof VectorClockSchema>;

// Intent Broadcast
export const IntentSchema = z.object({
  intentId: z.string().uuid(),
  agentId: z.string().uuid(),
  actionType: ActionTypeSchema,
  targetResource: z.string().min(1).max(256),
  resourceType: ResourceTypeSchema,
  estimatedCompletion: z.string().datetime(),
  dependencies: z.array(z.string().uuid()).default([]),
  priority: z.number().int().min(1).max(10).default(5),
  payload: z.record(z.unknown()).default({}),  // Full details: new API spec, schema diff, etc.
  vectorClock: VectorClockSchema,
  announcedAt: z.string().datetime().optional(),
});

export type Intent = z.infer<typeof IntentSchema>;

// World State Current View
export const WorldStateResourceSchema = z.object({
  resourceId: z.string(),
  resourceType: ResourceTypeSchema,
  ownerAgentId: z.string().uuid().nullable(),
  currentVersion: z.string().nullable(),
  status: z.enum(['stable', 'modifying', 'locked', 'deprecated']),
  metadata: z.record(z.unknown()).default({}),
  updatedAt: z.string().datetime(),
  updatedBy: z.string().uuid(),
});

export type WorldStateResource = z.infer<typeof WorldStateResourceSchema>;

// Conflict Detection Result
export const ConflictDetectionSchema = z.object({
  detectionId: z.string().uuid(),
  newIntentId: z.string().uuid(),
  conflictingIntentIds: z.array(z.string().uuid()),
  conflictType: ConflictTypeSchema,
  severity: ConflictSeveritySchema,
  resolution: ResolutionSchema,
  resolutionReason: z.string(),
  resolvedBy: z.enum(['deterministic_rule', 'human', 'lease_timeout']),
  timestamp: z.string().datetime(),
});

export type ConflictDetection = z.infer<typeof ConflictDetectionSchema>;

// Lease
export const LeaseSchema = z.object({
  id: z.string().uuid(),
  leaseId: z.string(),
  intentId: z.string().uuid(),
  agentId: z.string().uuid(),
  resourceId: z.string(),
  resourceType: ResourceTypeSchema,
  leaseType: LeaseTypeSchema,
  ttlSeconds: z.number().int().positive().default(300),
  acquiredAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  renewedCount: z.number().int().default(0),
  maxRenewals: z.number().int().default(3),
  status: LeaseStatusSchema,
  metadata: z.record(z.unknown()).default({}),
});

export type Lease = z.infer<typeof LeaseSchema>;

// Ownership
export const OwnershipSchema = z.object({
  resourceId: z.string(),
  resourceType: ResourceTypeSchema,
  ownerAgentId: z.string().uuid(),
  ownershipType: z.enum(['exclusive', 'primary', 'contributor']),
  establishedAt: z.string().datetime(),
  establishedBy: z.string().uuid(),
  metadata: z.record(z.unknown()).default({}),
});

export type Ownership = z.infer<typeof OwnershipSchema>;

// Agent Connectivity
export const AgentConnectivitySchema = z.object({
  agentId: z.string().uuid(),
  lastHeartbeat: z.string().datetime(),
  status: z.enum(['connected', 'partitioned', 'offline']),
  partitionDetectedAt: z.string().datetime().nullable(),
  partitionReason: z.string().nullable(),
  worldStateVersion: VectorClockSchema,
  pendingIntents: z.array(z.string().uuid()).default([]),
  metadata: z.record(z.unknown()).default({}),
});

export type AgentConnectivity = z.infer<typeof AgentConnectivitySchema>;

// ============================================
// COORDINATION ENGINE
// ============================================

export interface CoordinationConfig {
  // Conflict resolution rules
  resolutionRules: {
    ownershipPriority: boolean;      // Owner wins
    timestampPriority: boolean;      // Older intent wins
    priorityWeight: number;          // Priority weight (1-10)
    dependencyWeight: number;        // Fewer deps wins
  };
  // Lease defaults
  leaseDefaults: {
    defaultTtlSeconds: number;
    maxRenewals: number;
    renewalThresholdSeconds: number;  // Renew when this much time left
  };
  // Partition handling
  partitionConfig: {
    heartbeatIntervalMs: number;
    partitionTimeoutMs: number;       // No heartbeat = partitioned
    offlineTimeoutMs: number;         // Partitioned this long = offline
    allowExecutionDuringPartition: boolean;
    syncStrategyOnReconnect: 'merge' | 'rebase' | 'abort_pending';
  };
  // Performance
  maxConcurrentConflictChecks: number;
  intentTtlHours: number;             // Auto-expire stale intents
}

const DEFAULT_CONFIG: CoordinationConfig = {
  resolutionRules: {
    ownershipPriority: true,
    timestampPriority: true,
    priorityWeight: 0.3,
    dependencyWeight: 0.2,
  },
  leaseDefaults: {
    defaultTtlSeconds: 300,      // 5 min
    maxRenewals: 3,
    renewalThresholdSeconds: 60, // Renew at 1 min remaining
  },
  partitionConfig: {
    heartbeatIntervalMs: 5000,
    partitionTimeoutMs: 15000,   // 15 sec no heartbeat = partitioned
    offlineTimeoutMs: 300000,    // 5 min partitioned = offline
    allowExecutionDuringPartition: false,
    syncStrategyOnReconnect: 'merge',
  },
  maxConcurrentConflictChecks: 100,
  intentTtlHours: 24,
};

export class DistributedCoordination extends EventEmitter {
  private supabase: ReturnType<typeof createClient>;
  private config: CoordinationConfig;
  private agentId: string;
  private localVectorClock: VectorClock = {};
  private heartbeatTimer?: NodeJS.Timeout;
  private leaseRenewalTimers: Map<string, NodeJS.Timeout> = new Map();
  private conflictCheckQueue: Intent[] = [];
  private isProcessingQueue = false;

  constructor(
    supabaseUrl: string,
    supabaseKey: string,
    agentId: string,
    config: Partial<CoordinationConfig> = {}
  ) {
    super();
    this.supabase = createClient(supabaseUrl, supabaseKey);
    this.agentId = agentId;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.localVectorClock[agentId] = 0;
  }

  // ============================================
  // LIFECYCLE
  // ============================================

  async start(): Promise<void> {
    // Register agent connectivity
    await this.registerConnectivity();
    
    // Start heartbeat
    this.heartbeatTimer = setInterval(
      () => this.sendHeartbeat(),
      this.config.partitionConfig.heartbeatIntervalMs
    );
    
    // Start lease renewal monitor
    this.startLeaseMonitor();
    
    // Start intent TTL cleaner
    this.startIntentCleaner();
    
    // Listen for external events (via pg_notify or polling)
    this.startEventListener();
    
    this.emit('started', this.agentId);
  }

  async stop(): Promise<void> {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    for (const timer of this.leaseRenewalTimers.values()) clearInterval(timer);
    
    // Release all leases
    await this.releaseAllLeases();
    
    // Withdraw pending intents
    await this.withdrawPendingIntents();
    
    // Mark offline
    await this.updateConnectivityStatus('offline');
    
    this.emit('stopped', this.agentId);
  }

  // ============================================
  // INTENT BROADCAST
  // ============================================

  /**
   * Broadcast intent - returns conflict detection result
   * This is the MAIN entry point for any agent action
   */
  async broadcastIntent(
    actionType: z.infer<typeof ActionTypeSchema>,
    targetResource: string,
    resourceType: z.infer<typeof ResourceTypeSchema>,
    estimatedDurationMinutes: number,
    payload: Record<string, unknown> = {},
    dependencies: string[] = []
  ): Promise<{ intent: Intent; conflicts: ConflictDetection[]; lease?: Lease }> {
    
    // 1. Increment vector clock
    this.incrementVectorClock();
    
    // 2. Build intent
    const intent: Intent = {
      intentId: uuidv4(),
      agentId: this.agentId,
      actionType,
      targetResource,
      resourceType,
      estimatedCompletion: new Date(Date.now() + estimatedDurationMinutes * 60000).toISOString(),
      dependencies,
      priority: this.calculatePriority(actionType, resourceType),
      payload,
      vectorClock: { ...this.localVectorClock },
      announcedAt: new Date().toISOString(),
    };
    
    // 3. Detect conflicts BEFORE persisting
    const worldState = await this.getWorldState();
    const conflicts = await this.detectConflicts(intent, worldState);
    
    // 4. Apply deterministic resolution
    const resolution = this.resolveConflicts(intent, conflicts, worldState);
    
    // 5. Persist intent with resolution
    await this.persistIntent(intent, resolution);
    
    // 6. If proceed - acquire lease
    let lease: Lease | undefined;
    if (resolution.overallResolution === 'proceed') {
      lease = await this.acquireLease(intent);
      if (!lease) {
        // Lease acquisition failed - re-evaluate
        const newConflicts = await this.detectConflicts(intent, await this.getWorldState());
        const newResolution = this.resolveConflicts(intent, newConflicts, await this.getWorldState());
        if (newResolution.overallResolution !== 'proceed') {
          await this.updateIntentStatus(intent.intentId, 'aborted', 'Lease acquisition failed after conflict resolution');
          return { intent, conflicts: newConflicts };
        }
        // Retry lease
        lease = await this.acquireLease(intent);
      }
    }
    
    // 7. Update world state
    await this.updateWorldStateForIntent(intent, lease);
    
    // 8. Emit event
    this.emit('intentBroadcast', { intent, conflicts, resolution, lease });
    
    return { intent, conflicts, lease };
  }

  /**
   * Detect conflicts against current world state
   */
  async detectConflicts(newIntent: Intent, worldState: WorldStateResource[]): Promise<ConflictDetection[]> {
    const conflicts: ConflictDetection[] = [];
    
    // Get active intents for same resource
    const { data: activeIntents } = await this.supabase
      .from('intent_broadcasts')
      .select('*')
      .eq('target_resource', newIntent.targetResource)
      .in('status', ['announced', 'waiting', 'executing'])
      .neq('agent_id', newIntent.agentId);
    
    if (!activeIntents || activeIntents.length === 0) {
      return conflicts;
    }
    
    // Check each active intent for conflicts
    for (const existing of activeIntents) {
      const conflict = this.analyzeConflict(newIntent, existing, worldState);
      if (conflict) {
        conflicts.push(conflict);
      }
    }
    
    // Check dependency cycles
    const cycleConflict = await this.checkDependencyCycles(newIntent);
    if (cycleConflict) conflicts.push(cycleConflict);
    
    // Check ownership violations
    const ownershipConflict = this.checkOwnershipViolation(newIntent, worldState);
    if (ownershipConflict) conflicts.push(ownershipConflict);
    
    // Check contract breaking changes
    const contractConflict = await this.checkContractBreaking(newIntent, worldState);
    if (contractConflict) conflicts.push(contractConflict);
    
    // Persist conflict detections
    for (const conflict of conflicts) {
      await this.persistConflictDetection(conflict);
    }
    
    return conflicts;
  }

  private analyzeConflict(
    newIntent: Intent,
    existing: Record<string, unknown>,
    worldState: WorldStateResource[]
  ): ConflictDetection | null {
    const existingAction = existing.action_type as string;
    const newAction = newIntent.actionType;
    
    // Write-Write conflict: both modifying same resource
    const writeActions = ['create', 'modify', 'delete', 'migrate', 'configure'];
    if (writeActions.includes(newAction) && writeActions.includes(existingAction)) {
      return this.createConflictDetection(
        newIntent.intentId,
        [existing.id as string],
        'resource_write_write',
        'high',
        `Write-write conflict: ${newAction} vs ${existingAction} on ${newIntent.targetResource}`
      );
    }
    
    // Read-Write conflict: one reading while other writing
    const readActions = ['read', 'test'];
    if ((readActions.includes(newAction) && writeActions.includes(existingAction)) ||
        (writeActions.includes(newAction) && readActions.includes(existingAction))) {
      return this.createConflictDetection(
        newIntent.intentId,
        [existing.id as string],
        'resource_read_write',
        'medium',
        `Read-write conflict: ${newAction} vs ${existingAction} on ${newIntent.targetResource}`
      );
    }
    
    // Lease conflict: existing has active lease
    if (existing.lease_id) {
      const { data: lease } = await this.supabase
        .from('leases')
        .select('*')
        .eq('id', existing.lease_id)
        .eq('status', 'active')
        .maybeSingle();
      
      if (lease && new Date(lease.expires_at) > new Date()) {
        return this.createConflictDetection(
          newIntent.intentId,
          [existing.id as string],
          'lease_conflict',
          'high',
          `Active lease held by ${existing.agent_id} until ${lease.expires_at}`
        );
      }
    }
    
    return null;
  }

  private async checkDependencyCycles(newIntent: Intent): Promise<ConflictDetection | null> {
    // Build dependency graph and check for cycles
    const visited = new Set<string>();
    const recursionStack = new Set<string>();
    
    const checkCycle = async (intentId: string): Promise<boolean> => {
      if (recursionStack.has(intentId)) return true;
      if (visited.has(intentId)) return false;
      
      visited.add(intentId);
      recursionStack.add(intentId);
      
      const { data: intent } = await this.supabase
        .from('intent_broadcasts')
        .select('dependencies')
        .eq('intent_id', intentId)
        .maybeSingle();
      
      if (intent?.dependencies) {
        for (const depId of intent.dependencies) {
          if (await checkCycle(depId)) return true;
        }
      }
      
      recursionStack.delete(intentId);
      return false;
    };
    
    // Check if adding newIntent's dependencies creates a cycle
    for (const depId of newIntent.dependencies) {
      if (await checkCycle(depId)) {
        return this.createConflictDetection(
          newIntent.intentId,
          newIntent.dependencies,
          'dependency_cycle',
          'critical',
          `Dependency cycle detected involving ${depId}`
        );
      }
    }
    
    return null;
  }

  private checkOwnershipViolation(
    newIntent: Intent,
    worldState: WorldStateResource[]
  ): ConflictDetection | null {
    const resource = worldState.find(r => r.resourceId === newIntent.targetResource);
    if (!resource || !resource.ownerAgentId) return null;
    
    if (resource.ownerAgentId !== newIntent.agentId) {
      const writeActions = ['create', 'modify', 'delete', 'migrate', 'configure'];
      if (writeActions.includes(newIntent.actionType)) {
        return this.createConflictDetection(
          newIntent.intentId,
          [],
          'ownership_violation',
          'high',
          `Resource ${newIntent.targetResource} owned by ${resource.ownerAgentId}, not ${newIntent.agentId}`
        );
      }
    }
    return null;
  }

  private async checkContractBreaking(
    newIntent: Intent,
    worldState: WorldStateResource[]
  ): Promise<ConflictDetection | null> {
    if (newIntent.resourceType !== 'api' || newIntent.actionType !== 'modify') return null;
    
    const payload = newIntent.payload as Record<string, unknown>;
    const breakingChanges = payload.breakingChanges as boolean;
    const changeType = payload.changeType as string;
    
    if (breakingChanges || changeType === 'breaking') {
      // Check if other agents depend on this API
      const { data: dependents } = await this.supabase
        .from('intent_broadcasts')
        .select('agent_id, intent_id')
        .eq('target_resource', newIntent.targetResource)
        .eq('action_type', 'read')
        .in('status', ['announced', 'waiting', 'executing'])
        .neq('agent_id', newIntent.agentId);
      
      if (dependents && dependents.length > 0) {
        return this.createConflictDetection(
          newIntent.intentId,
          dependents.map(d => d.intent_id as string),
          'contract_breaking',
          'critical',
          `Breaking API change affects ${dependents.length} dependent agents`
        );
      }
    }
    return null;
  }

  private createConflictDetection(
    newIntentId: string,
    conflictingIntentIds: string[],
    conflictType: z.infer<typeof ConflictTypeSchema>,
    severity: z.infer<typeof ConflictSeveritySchema>,
    reason: string
  ): ConflictDetection {
    return {
      detectionId: uuidv4(),
      newIntentId,
      conflictingIntentIds,
      conflictType,
      severity,
      resolution: 'wait',  // Default, will be resolved by resolveConflicts
      resolutionReason: reason,
      resolvedBy: 'deterministic_rule',
      timestamp: new Date().toISOString(),
    };
  }

  // ============================================
  // DETERMINISTIC CONFLICT RESOLUTION
  // ============================================

  private resolveConflicts(
    newIntent: Intent,
    conflicts: ConflictDetection[],
    worldState: WorldStateResource[]
  ): { overallResolution: ResolutionSchema; perConflict: Map<string, ResolutionSchema>; reason: string } {
    
    if (conflicts.length === 0) {
      return { overallResolution: 'proceed', perConflict: new Map(), reason: 'No conflicts detected' };
    }
    
    const resolutions = new Map<string, ResolutionSchema>();
    let overallResolution: ResolutionSchema = 'proceed';
    const reasons: string[] = [];
    
    for (const conflict of conflicts) {
      let resolution: ResolutionSchema = 'wait';
      let reason = '';
      
      // Rule 1: Ownership priority
      if (this.config.resolutionRules.ownershipPriority) {
        const ownershipResolution = this.resolveByOwnership(conflict, newIntent, worldState);
        if (ownershipResolution) {
          resolution = ownershipResolution.resolution;
          reason = ownershipResolution.reason;
        }
      }
      
      // Rule 2: Timestamp priority (older intent wins)
      if (resolution === 'wait' && this.config.resolutionRules.timestampPriority) {
        const timestampResolution = await this.resolveByTimestamp(conflict, newIntent);
        if (timestampResolution) {
          resolution = timestampResolution.resolution;
          reason = timestampResolution.reason;
        }
      }
      
      // Rule 3: Priority weight
      if (resolution === 'wait') {
        const priorityResolution = this.resolveByPriority(conflict, newIntent);
        if (priorityResolution) {
          resolution = priorityResolution.resolution;
          reason = priorityResolution.reason;
        }
      }
      
      // Rule 4: Dependency weight (fewer deps wins)
      if (resolution === 'wait') {
        const depResolution = this.resolveByDependencies(conflict, newIntent);
        if (depResolution) {
          resolution = depResolution.resolution;
          reason = depResolution.reason;
        }
      }
      
      // Default: escalate critical, wait for others
      if (resolution === 'wait') {
        if (conflict.severity === 'critical') {
          resolution = 'escalate';
          reason = 'Critical conflict unresolved by deterministic rules';
        } else {
          resolution = 'wait';
          reason = 'Waiting for conflicting intent to complete';
        }
      }
      
      resolutions.set(conflict.detectionId, resolution);
      reasons.push(`${conflict.conflictType}: ${resolution} (${reason})`);
      
      // Overall resolution is the most restrictive
      const restrictiveness: Record<ResolutionSchema, number> = { proceed: 0, wait: 1, abort: 2, escalate: 3 };
      if (restrictiveness[resolution] > restrictiveness[overallResolution]) {
        overallResolution = resolution;
      }
    }
    
    return {
      overallResolution,
      perConflict: resolutions,
      reason: reasons.join('; '),
    };
  }

  private resolveByOwnership(
    conflict: ConflictDetection,
    newIntent: Intent,
    worldState: WorldStateResource[]
  ): { resolution: ResolutionSchema; reason: string } | null {
    const resource = worldState.find(r => r.resourceId === newIntent.targetResource);
    if (!resource?.ownerAgentId) return null;
    
    if (resource.ownerAgentId === newIntent.agentId) {
      // We own it - we win, others must wait/abort
      return { resolution: 'proceed', reason: 'Ownership priority: we own this resource' };
    } else {
      // Someone else owns it - we must wait or abort
      const writeActions = ['create', 'modify', 'delete', 'migrate', 'configure'];
      if (writeActions.includes(newIntent.actionType)) {
        return { resolution: 'abort', reason: `Ownership violation: ${resource.ownerAgentId} owns ${newIntent.targetResource}` };
      }
      return { resolution: 'wait', reason: 'Non-owner read access - wait for owner' };
    }
  }

  private async resolveByTimestamp(
    conflict: ConflictDetection,
    newIntent: Intent
  ): Promise<{ resolution: ResolutionSchema; reason: string } | null> {
    // Get conflicting intents' announcement times
    const { data: conflicting } = await this.supabase
      .from('intent_broadcasts')
      .select('intent_id, announced_at, agent_id')
      .in('intent_id', conflict.conflictingIntentIds);
    
    if (!conflicting || conflicting.length === 0) return null;
    
    const newAnnounced = new Date(newIntent.announcedAt!).getTime();
    const oldestConflicting = Math.min(...conflicting.map(c => new Date(c.announced_at).getTime()));
    
    if (newAnnounced > oldestConflicting) {
      // We announced later - we wait
      return { resolution: 'wait', reason: `Timestamp priority: conflicting intent announced earlier` };
    } else {
      // We announced first - we proceed, they should wait
      return { resolution: 'proceed', reason: 'Timestamp priority: we announced first' };
    }
  }

  private resolveByPriority(
    conflict: ConflictDetection,
    newIntent: Intent
  ): { resolution: ResolutionSchema; reason: string } | null {
    // Get conflicting intents' priorities
    const { data: conflicting } = await this.supabase
      .from('intent_broadcasts')
      .select('intent_id, priority, agent_id')
      .in('intent_id', conflict.conflictingIntentIds);
    
    if (!conflicting || conflicting.length === 0) return null;
    
    const maxConflictingPriority = Math.max(...conflicting.map(c => c.priority));
    
    if (newIntent.priority < maxConflictingPriority) {
      // Lower priority number = higher priority
      return { resolution: 'proceed', reason: `Priority: we have higher priority (${newIntent.priority} vs ${maxConflictingPriority})` };
    } else if (newIntent.priority > maxConflictingPriority) {
      return { resolution: 'wait', reason: `Priority: conflicting intent has higher priority` };
    }
    return null; // Equal priority - no decision
  }

  private resolveByDependencies(
    conflict: ConflictDetection,
    newIntent: Intent
  ): { resolution: ResolutionSchema; reason: string } | null {
    const { data: conflicting } = await this.supabase
      .from('intent_broadcasts')
      .select('intent_id, dependencies')
      .in('intent_id', conflict.conflictingIntentIds);
    
    if (!conflicting || conflicting.length === 0) return null;
    
    const minConflictingDeps = Math.min(...conflicting.map(c => (c.dependencies as string[]).length));
    const ourDeps = newIntent.dependencies.length;
    
    if (ourDeps < minConflictingDeps) {
      return { resolution: 'proceed', reason: `Fewer dependencies (${ourDeps} vs ${minConflictingDeps})` };
    } else if (ourDeps > minConflictingDeps) {
      return { resolution: 'wait', reason: `More dependencies than conflicting intent` };
    }
    return null;
  }

  // ============================================
  // LEASE MANAGEMENT
  // ============================================

  private async acquireLease(intent: Intent): Promise<Lease | null> {
    const leaseType = this.determineLeaseType(intent.actionType);
    const ttl = this.config.leaseDefaults.defaultTtlSeconds;
    const expiresAt = new Date(Date.now() + ttl * 1000);
    
    // Use advisory lock for atomic lease acquisition
    const lockKey = this.hashResource(intent.targetResource);
    const { data: lockAcquired } = await this.supabase.rpc('pg_try_advisory_lock', { lock_key: lockKey });
    
    if (!lockAcquired) {
      return null; // Could not acquire lock
    }
    
    try {
      // Double-check no active lease exists
      const { data: existingLease } = await this.supabase
        .from('leases')
        .select('*')
        .eq('resource_id', intent.targetResource)
        .eq('status', 'active')
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      
      if (existingLease) {
        return null;
      }
      
      // Create lease
      const lease: Lease = {
        id: uuidv4(),
        leaseId: `LEASE-${Date.now().toString(36).toUpperCase()}-${uuidv4().slice(0, 6)}`,
        intentId: intent.intentId,
        agentId: this.agentId,
        resourceId: intent.targetResource,
        resourceType: intent.resourceType,
        leaseType,
        ttlSeconds: ttl,
        acquiredAt: new Date().toISOString(),
        expiresAt: expiresAt.toISOString(),
        renewedCount: 0,
        maxRenewals: this.config.leaseDefaults.maxRenewals,
        status: 'active',
        metadata: { intentAction: intent.actionType },
      };
      
      const { error } = await this.supabase.from('leases').insert(lease);
      if (error) throw new Error(`Lease creation failed: ${error.message}`);
      
      // Schedule renewal
      this.scheduleLeaseRenewal(lease);
      
      // Update intent with lease
      await this.supabase
        .from('intent_broadcasts')
        .update({ lease_id: lease.id, status: 'executing', started_at: new Date().toISOString() })
        .eq('intent_id', intent.intentId);
      
      return lease;
    } finally {
      await this.supabase.rpc('pg_advisory_unlock', { lock_key: lockKey });
    }
  }

  private determineLeaseType(actionType: string): z.infer<typeof LeaseTypeSchema> {
    const exclusiveActions = ['modify', 'delete', 'migrate', 'configure', 'deploy'];
    if (exclusiveActions.includes(actionType)) return 'exclusive';
    if (actionType === 'create') return 'intent'; // Intent lease - reserve name
    return 'shared'; // read, test
  }

  private scheduleLeaseRenewal(lease: Lease): void {
    const renewalTime = (lease.ttlSeconds - this.config.leaseDefaults.renewalThresholdSeconds) * 1000;
    
    const timer = setTimeout(async () => {
      await this.renewLease(lease.id);
    }, renewalTime);
    
    this.leaseRenewalTimers.set(lease.id, timer);
  }

  async renewLease(leaseId: string): Promise<boolean> {
    const { data: lease } = await this.supabase
      .from('leases')
      .select('*')
      .eq('id', leaseId)
      .eq('status', 'active')
      .maybeSingle();
    
    if (!lease) return false;
    
    if (lease.renewed_count >= lease.max_renewals) {
      // Max renewals reached - let expire
      return false;
    }
    
    const newExpiresAt = new Date(Date.now() + lease.ttl_seconds * 1000);
    
    const { error } = await this.supabase
      .from('leases')
      .update({
        expires_at: newExpiresAt.toISOString(),
        renewed_count: lease.renewed_count + 1,
      })
      .eq('id', leaseId);
    
    if (error) return false;
    
    // Reschedule renewal
    this.scheduleLeaseRenewal({ ...lease, expires_at: newExpiresAt.toISOString(), renewed_count: lease.renewed_count + 1 });
    
    return true;
  }

  async releaseLease(leaseId: string): Promise<void> {
    const timer = this.leaseRenewalTimers.get(leaseId);
    if (timer) {
      clearTimeout(timer);
      this.leaseRenewalTimers.delete(leaseId);
    }
    
    await this.supabase
      .from('leases')
      .update({ status: 'released' })
      .eq('id', leaseId);
    
    // Release advisory lock
    const { data: lease } = await this.supabase
      .from('leases')
      .select('resource_id')
      .eq('id', leaseId)
      .maybeSingle();
    
    if (lease) {
      const lockKey = this.hashResource(lease.resource_id);
      await this.supabase.rpc('pg_advisory_unlock', { lock_key: lockKey });
    }
  }

  private async releaseAllLeases(): Promise<void> {
    const { data: leases } = await this.supabase
      .from('leases')
      .select('id')
      .eq('agent_id', this.agentId)
      .eq('status', 'active');
    
    if (leases) {
      for (const lease of leases) {
        await this.releaseLease(lease.id);
      }
    }
  }

  // ============================================
  // WORLD STATE MANAGEMENT
  // ============================================

  async getWorldState(): Promise<WorldStateResource[]> {
    const { data, error } = await this.supabase
      .from('world_state_current')
      .select('*');
    
    if (error) throw new Error(`World state fetch failed: ${error.message}`);
    return (data ?? []).map(this.mapWorldStateResource);
  }

  private async updateWorldStateForIntent(intent: Intent, lease?: Lease): Promise<void> {
    const updates: Partial<WorldStateResource> = {
      status: lease ? 'locked' : 'modifying',
      updatedAt: new Date().toISOString(),
      updatedBy: this.agentId,
    };
    
    if (lease) {
      updates.metadata = { leaseId: lease.id, leaseExpiresAt: lease.expiresAt };
    }
    
    const { error } = await this.supabase
      .from('world_state_current')
      .upsert({
        resource_id: intent.targetResource,
        resource_type: intent.resourceType,
        ...updates,
      });
    
    if (error) throw new Error(`World state update failed: ${error.message}`);
    
    // Emit world state event
    await this.emitWorldStateEvent('intent_broadcast', intent, lease);
  }

  async completeIntent(intentId: string, result: Record<string, unknown>): Promise<void> {
    // Release lease
    const { data: intent } = await this.supabase
      .from('intent_broadcasts')
      .select('lease_id, target_resource, resource_type')
      .eq('intent_id', intentId)
      .maybeSingle();
    
    if (intent?.lease_id) {
      await this.releaseLease(intent.lease_id);
    }
    
    // Update intent status
    await this.supabase
      .from('intent_broadcasts')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
        payload: result,
      })
      .eq('intent_id', intentId);
    
    // Update world state to stable
    if (intent) {
      await this.supabase
        .from('world_state_current')
        .update({
          status: 'stable',
          current_version: result.version as string ?? 'updated',
          updated_at: new Date().toISOString(),
          updated_by: this.agentId,
          metadata: {},
        })
        .eq('resource_id', intent.target_resource);
    }
    
    // Emit completion event
    await this.emitWorldStateEvent('intent_completed', { intentId, result });
    
    this.emit('intentCompleted', { intentId, result });
  }

  async abortIntent(intentId: string, reason: string): Promise<void> {
    const { data: intent } = await this.supabase
      .from('intent_broadcasts')
      .select('lease_id, target_resource')
      .eq('intent_id', intentId)
      .maybeSingle();
    
    if (intent?.lease_id) {
      await this.releaseLease(intent.lease_id);
    }
    
    await this.supabase
      .from('intent_broadcasts')
      .update({
        status: 'aborted',
        aborted_reason: reason,
        completed_at: new Date().toISOString(),
      })
      .eq('intent_id', intentId);
    
    if (intent) {
      await this.supabase
        .from('world_state_current')
        .update({ status: 'stable', updated_at: new Date().toISOString() })
        .eq('resource_id', intent.target_resource);
    }
    
    await this.emitWorldStateEvent('intent_withdrawn', { intentId, reason });
    
    this.emit('intentAborted', { intentId, reason });
  }

  // ============================================
  // NETWORK PARTITION HANDLING
  // ============================================

  private async registerConnectivity(): Promise<void> {
    const vectorClock = await this.getCurrentVectorClock();
    
    await this.supabase
      .from('agent_connectivity')
      .upsert({
        agent_id: this.agentId,
        last_heartbeat: new Date().toISOString(),
        status: 'connected',
        world_state_version: vectorClock,
      });
  }

  private async sendHeartbeat(): Promise<void> {
    this.incrementVectorClock();
    const vectorClock = { ...this.localVectorClock };
    
    const { error } = await this.supabase
      .from('agent_connectivity')
      .update({
        last_heartbeat: new Date().toISOString(),
        status: 'connected',
        world_state_version: vectorClock,
        partition_detected_at: null,
        partition_reason: null,
      })
      .eq('agent_id', this.agentId);
    
    if (error) {
      console.error('Heartbeat failed:', error);
      // Check if we're partitioned
      await this.checkPartitionStatus();
    }
  }

  private async checkPartitionStatus(): Promise<void> {
    const { data: connectivity } = await this.supabase
      .from('agent_connectivity')
      .select('*')
      .eq('agent_id', this.agentId)
      .maybeSingle();
    
    if (!connectivity) return;
    
    const lastHeartbeat = new Date(connectivity.last_heartbeat).getTime();
    const now = Date.now();
    const elapsed = now - lastHeartbeat;
    
    if (elapsed > this.config.partitionConfig.offlineTimeoutMs) {
      // Offline - abort pending intents
      await this.handleOffline();
    } else if (elapsed > this.config.partitionConfig.partitionTimeoutMs) {
      // Partitioned
      await this.handlePartitioned(elapsed);
    }
  }

  private async handlePartitioned(elapsedMs: number): Promise<void> {
    await this.supabase
      .from('agent_connectivity')
      .update({
        status: 'partitioned',
        partition_detected_at: new Date().toISOString(),
        partition_reason: `No heartbeat for ${Math.round(elapsedMs / 1000)}s`,
      })
      .eq('agent_id', this.agentId);
    
    if (!this.config.partitionConfig.allowExecutionDuringPartition) {
      // Pause new intent broadcasts
      this.emit('partitioned', { elapsedMs, allowExecution: false });
    }
  }

  private async handleOffline(): Promise<void> {
    await this.supabase
      .from('agent_connectivity')
      .update({ status: 'offline' })
      .eq('agent_id', this.agentId);
    
    // Abort all pending intents
    await this.withdrawPendingIntents('Agent went offline');
    
    this.emit('offline');
  }

  async onReconnect(): Promise<void> {
    const { data: connectivity } = await this.supabase
      .from('agent_connectivity')
      .select('*')
      .eq('agent_id', this.agentId)
      .maybeSingle();
    
    const strategy = this.config.partitionConfig.syncStrategyOnReconnect;
    const lastKnownVersion = connectivity?.world_state_version ?? {};
    
    // Get current world state
    const currentState = await this.getWorldState();
    const currentVersion = await this.getCurrentVectorClock();
    
    // Check for conflicts between last known and current
    const conflicts = this.compareVectorClocks(lastKnownVersion, currentVersion);
    
    switch (strategy) {
      case 'merge':
        // Merge our pending intents with current state
        await this.mergePendingIntents(currentState);
        break;
      case 'rebase':
        // Rebase our intents on top of current state
        await this.rebasePendingIntents(currentState);
        break;
      case 'abort_pending':
        // Abort all our pending intents
        await this.withdrawPendingIntents('Rebase on reconnect');
        break;
    }
    
    // Update connectivity
    await this.supabase
      .from('agent_connectivity')
      .update({
        status: 'connected',
        partition_detected_at: null,
        partition_reason: null,
        world_state_version: currentVersion,
      })
      .eq('agent_id', this.agentId);
    
    this.emit('reconnected', { strategy, conflicts });
  }

  private async mergePendingIntents(currentState: WorldStateResource[]): Promise<void> {
    const { data: pendingIntents } = await this.supabase
      .from('intent_broadcasts')
      .select('*')
      .eq('agent_id', this.agentId)
      .in('status', ['announced', 'waiting']);
    
    if (!pendingIntents) return;
    
    for (const intent of pendingIntents) {
      // Re-check conflicts against current state
      const conflicts = await this.detectConflicts(this.mapIntent(intent), currentState);
      const resolution = this.resolveConflicts(this.mapIntent(intent), conflicts, currentState);
      
      if (resolution.overallResolution === 'proceed') {
        // Keep intent, try to acquire lease
        const lease = await this.acquireLease(this.mapIntent(intent));
        if (!lease) {
          await this.updateIntentStatus(intent.intent_id, 'waiting', 'Lease not available after merge');
        }
      } else if (resolution.overallResolution === 'abort') {
        await this.abortIntent(intent.intent_id, `Conflict on reconnect: ${resolution.reason}`);
      }
      // If wait - keep as waiting
    }
  }

  private async rebasePendingIntents(currentState: WorldStateResource[]): Promise<void> {
    // For rebase, we withdraw and re-broadcast with updated vector clock
    await this.withdrawPendingIntents('Rebasing on reconnect');
    
    const { data: pendingIntents } = await this.supabase
      .from('intent_broadcasts')
      .select('*')
      .eq('agent_id', this.agentId)
      .eq('status', 'aborted')
      .eq('aborted_reason', 'Rebasing on reconnect');
    
    if (!pendingIntents) return;
    
    for (const intent of pendingIntents) {
      // Re-broadcast with new vector clock
      await this.broadcastIntent(
        intent.action_type as any,
        intent.target_resource,
        intent.resource_type as any,
        this.estimateRemainingMinutes(intent),
        intent.payload as Record<string, unknown>,
        intent.dependencies as string[]
      );
    }
  }

  private async withdrawPendingIntents(reason = 'Withdrawn'): Promise<void> {
    const { data: pending } = await this.supabase
      .from('intent_broadcasts')
      .select('intent_id, lease_id')
      .eq('agent_id', this.agentId)
      .in('status', ['announced', 'waiting', 'executing']);
    
    if (!pending) return;
    
    for (const intent of pending) {
      if (intent.lease_id) await this.releaseLease(intent.lease_id);
      await this.abortIntent(intent.intent_id, reason);
    }
  }

  // ============================================
  // INTEGRATION INTERFACES
  // ============================================

  /**
   * Integration with Handoff Protocol
   * Before handoff, check if target resource has conflicts
   */
  async checkHandoffConflicts(
    targetResource: string,
    actionType: string
  ): Promise<{ canProceed: boolean; conflicts: ConflictDetection[] }> {
    const worldState = await this.getWorldState();
    const mockIntent: Intent = {
      intentId: uuidv4(),
      agentId: this.agentId,
      actionType: actionType as any,
      targetResource,
      resourceType: this.inferResourceType(targetResource),
      estimatedCompletion: new Date(Date.now() + 30 * 60000).toISOString(),
      dependencies: [],
      priority: 5,
      payload: {},
      vectorClock: { ...this.localVectorClock },
    };
    
    const conflicts = await this.detectConflicts(mockIntent, worldState);
    const resolution = this.resolveConflicts(mockIntent, conflicts, worldState);
    
    return {
      canProceed: resolution.overallResolution === 'proceed',
      conflicts,
    };
  }

  /**
   * Integration with Capability Sandbox
   * Check if agent has capability for intent action
   */
  async validateIntentCapability(intent: Intent): Promise<boolean> {
    // This would call CapabilityBroker.execute with a 'check_capability' action
    // For now, return true - actual integration in the broker
    return true;
  }

  /**
   * Integration with Context Retrieval
   * Get relevant context for intent payload
   */
  async enrichIntentWithContext(intent: Intent): Promise<Intent> {
    // Would call ContextRetriever.retrieve with intent.targetResource as query
    return intent;
  }

  // ============================================
  // UTILITY METHODS
  // ============================================

  private incrementVectorClock(): void {
    this.localVectorClock[this.agentId] = (this.localVectorClock[this.agentId] ?? 0) + 1;
  }

  private async getCurrentVectorClock(): Promise<VectorClock> {
    // Merge local with latest from DB
    const { data } = await this.supabase
      .from('world_state_events')
      .select('vector_clock')
      .order('id', { ascending: false })
      .limit(10);
    
    const merged: VectorClock = { ...this.localVectorClock };
    if (data) {
      for (const event of data) {
        const vc = event.vector_clock as VectorClock;
        for (const [agent, seq] of Object.entries(vc)) {
          merged[agent] = Math.max(merged[agent] ?? 0, seq);
        }
      }
    }
    return merged;
  }

  private compareVectorClocks(local: VectorClock, remote: VectorClock): string[] {
    const conflicts: string[] = [];
    for (const [agent, localSeq] of Object.entries(local)) {
      const remoteSeq = remote[agent] ?? 0;
      if (localSeq > remoteSeq) {
        conflicts.push(`Agent ${agent}: local ${localSeq} > remote ${remoteSeq}`);
      }
    }
    return conflicts;
  }

  private calculatePriority(actionType: string, resourceType: string): number {
    // Lower = higher priority
    const priorityMap: Record<string, number> = {
      'deploy': 1,
      'migrate': 2,
      'delete': 3,
      'modify': 4,
      'configure': 5,
      'create': 6,
      'test': 7,
      'read': 8,
    };
    return priorityMap[actionType] ?? 5;
  }

  private estimateRemainingMinutes(intent: Record<string, unknown>): number {
    const estimated = new Date(intent.estimated_completion as string).getTime();
    const now = Date.now();
    return Math.max(1, Math.ceil((estimated - now) / 60000));
  }

  private inferResourceType(resource: string): z.infer<typeof ResourceTypeSchema> {
    if (resource.startsWith('api/') || resource.startsWith('endpoint/')) return 'api';
    if (resource.startsWith('db/') || resource.startsWith('schema/')) return 'database';
    if (resource.startsWith('file/') || resource.includes('.')) return 'file';
    if (resource.startsWith('service/')) return 'service';
    if (resource.startsWith('config/')) return 'configuration';
    if (resource.startsWith('infra/')) return 'infrastructure';
    return 'documentation';
  }

  private hashResource(resource: string): number {
    let hash = 0;
    for (let i = 0; i < resource.length; i++) {
      hash = ((hash << 5) - hash) + resource.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  private mapWorldStateResource(row: Record<string, unknown>): WorldStateResource {
    return {
      resourceId: row.resource_id as string,
      resourceType: row.resource_type as any,
      ownerAgentId: row.owner_agent_id as string | null,
      currentVersion: row.current_version as string | null,
      status: row.status as any,
      metadata: row.metadata as Record<string, unknown>,
      updatedAt: row.updated_at as string,
      updatedBy: row.updated_by as string,
    };
  }

  private mapIntent(row: Record<string, unknown>): Intent {
    return {
      intentId: row.intent_id as string,
      agentId: row.agent_id as string,
      actionType: row.action_type as any,
      targetResource: row.target_resource as string,
      resourceType: row.resource_type as any,
      estimatedCompletion: row.estimated_completion as string,
      dependencies: row.dependencies as string[],
      priority: row.priority as number,
      payload: row.payload as Record<string, unknown>,
      vectorClock: row.vector_clock as VectorClock,
      announcedAt: row.announced_at as string,
    };
  }

  private async persistIntent(intent: Intent, resolution: { overallResolution: ResolutionSchema; reason: string }): Promise<void> {
    const { error } = await this.supabase
      .from('intent_broadcasts')
      .insert({
        intent_id: intent.intentId,
        agent_id: intent.agentId,
        action_type: intent.actionType,
        target_resource: intent.targetResource,
        resource_type: intent.resourceType,
        estimated_completion: intent.estimatedCompletion,
        dependencies: intent.dependencies,
        priority: intent.priority,
        payload: intent.payload,
        vector_clock: intent.vectorClock,
        announced_at: intent.announcedAt,
        status: resolution.overallResolution === 'proceed' ? 'announced' : 'waiting',
      });
    
    if (error) throw new Error(`Intent persist failed: ${error.message}`);
  }

  private async persistConflictDetection(conflict: ConflictDetection): Promise<void> {
    const { error } = await this.supabase
      .from('conflict_detections')
      .insert({
        detection_id: conflict.detectionId,
        new_intent_id: conflict.newIntentId,
        conflicting_intent_ids: conflict.conflictingIntentIds,
        conflict_type: conflict.conflictType,
        severity: conflict.severity,
        resolution: conflict.resolution,
        resolution_reason: conflict.resolutionReason,
        resolved_by: conflict.resolvedBy,
      });
    
    if (error) throw new Error(`Conflict persist failed: ${error.message}`);
  }

  private async updateIntentStatus(intentId: string, status: string, reason?: string): Promise<void> {
    const updates: Record<string, unknown> = { status };
    if (reason) updates.aborted_reason = reason;
    if (status === 'completed' || status === 'aborted') updates.completed_at = new Date().toISOString();
    
    await this.supabase
      .from('intent_broadcasts')
      .update(updates)
      .eq('intent_id', intentId);
  }

  private async emitWorldStateEvent(
    eventType: string,
    payload: Record<string, unknown>,
    lease?: Lease
  ): Promise<void> {
    const vectorClock = await this.getCurrentVectorClock();
    const eventPayload = { ...payload, lease: lease ? { id: lease.id, expiresAt: lease.expiresAt } : null };
    
    // Compute hash chain
    const { data: lastEvent } = await this.supabase
      .from('world_state_events')
      .select('current_hash')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    
    const previousHash = lastEvent?.current_hash ?? 'genesis';
    const content = JSON.stringify({ eventType, payload: eventPayload, vectorClock, previousHash, timestamp: new Date().toISOString() });
    const currentHash = crypto.createHash('sha256').update(content).digest('hex');
    
    await this.supabase
      .from('world_state_events')
      .insert({
        event_type: eventType,
        agent_id: this.agentId,
        payload: eventPayload,
        vector_clock: vectorClock,
        previous_hash: previousHash,
        current_hash: currentHash,
      });
  }

  private startLeaseMonitor(): void {
    setInterval(async () => {
      const now = new Date();
      // Check for expired leases we hold
      const { data: expiringLeases } = await this.supabase
        .from('leases')
        .select('*')
        .eq('agent_id', this.agentId)
        .eq('status', 'active')
        .lt('expires_at', now.toISOString());
      
      if (expiringLeases) {
        for (const lease of expiringLeases) {
          await this.supabase
            .from('leases')
            .update({ status: 'expired' })
            .eq('id', lease.id);
          
          // Release advisory lock
          const lockKey = this.hashResource(lease.resource_id);
          await this.supabase.rpc('pg_advisory_unlock', { lock_key: lockKey });
          
          // Update intent
          await this.updateIntentStatus(lease.intent_id, 'aborted', 'Lease expired');
        }
      }
    }, 10000); // Check every 10 seconds
  }

  private startIntentCleaner(): void {
    setInterval(async () => {
      const cutoff = new Date(Date.now() - this.config.intentTtlHours * 3600000);
      
      await this.supabase
        .from('intent_broadcasts')
        .update({ status: 'superseded', aborted_reason: 'TTL expired' })
        .in('status', ['announced', 'waiting'])
        .lt('announced_at', cutoff.toISOString());
    }, 3600000); // Hourly
  }

  private startEventListener(): void {
    // In production: use pg_notify/LISTEN for real-time events
    // For now, poll for connectivity changes
    setInterval(async () => {
      await this.checkPartitionStatus();
      
      // Check for other agents coming online
      const { data: partitionedAgents } = await this.supabase
        .from('agent_connectivity')
        .select('agent_id, status')
        .eq('status', 'partitioned');
      
      if (partitionedAgents) {
        for (const agent of partitionedAgents) {
          const lastHb = await this.supabase
            .from('agent_connectivity')
            .select('last_heartbeat')
            .eq('agent_id', agent.agent_id)
            .maybeSingle();
          
          if (lastHb?.data) {
            const elapsed = Date.now() - new Date(lastHb.data.last_heartbeat).getTime();
            if (elapsed > this.config.partitionConfig.offlineTimeoutMs) {
              // Agent went offline - release their leases
              await this.handleAgentOffline(agent.agent_id);
            }
          }
        }
      }
    }, 30000);
  }

  private async handleAgentOffline(agentId: string): Promise<void> {
    // Release all leases held by offline agent
    const { data: leases } = await this.supabase
      .from('leases')
      .select('*')
      .eq('agent_id', agentId)
      .eq('status', 'active');
    
    if (leases) {
      for (const lease of leases) {
        await this.supabase
          .from('leases')
          .update({ status: 'revoked' })
          .eq('id', lease.id);
        
        // Release advisory lock
        const lockKey = this.hashResource(lease.resource_id);
        await this.supabase.rpc('pg_advisory_unlock', { lock_key: lockKey });
        
        // Abort associated intent
        await this.updateIntentStatus(lease.intent_id, 'aborted', `Owner agent ${agentId} went offline`);
      }
    }
    
    // Mark agent offline
    await this.supabase
      .from('agent_connectivity')
      .update({ status: 'offline' })
      .eq('agent_id', agentId);
  }
}

// ============================================
// POSTGRESQL FUNCTIONS (Run once)
// ============================================

/*
-- Advisory lock functions
CREATE OR REPLACE FUNCTION pg_try_advisory_lock(lock_key BIGINT)
RETURNS BOOLEAN AS $$
SELECT pg_try_advisory_lock(lock_key);
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_advisory_unlock(lock_key BIGINT)
RETURNS BOOLEAN AS $$
SELECT pg_advisory_unlock(lock_key);
$$ LANGUAGE sql;

-- Increment vector clock (merge)
CREATE OR REPLACE FUNCTION merge_vector_clocks(local JSONB, remote JSONB)
RETURNS JSONB AS $$
DECLARE
    result JSONB := local;
    key TEXT;
BEGIN
    FOR key IN SELECT jsonb_object_keys(remote)
    LOOP
        result := jsonb_set(result, ARRAY[key], GREATEST((local->>key)::int, (remote->>key)::int)::text::jsonb);
    END LOOP;
    RETURN result;
END;
$$ LANGUAGE plpgsql;
*/

// ============================================
// USAGE EXAMPLE
// ============================================

/*
const coordination = new DistributedCoordination(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
  'agent-frontend-001'
);

await coordination.start();

// Frontend agent wants to modify API contract
const { intent, conflicts, lease } = await coordination.broadcastIntent(
  'modify',
  'api/users',
  'api',
  30,  // 30 minutes estimated
  {
    changeType: 'add_field',
    newField: 'preferences',
    breakingChanges: false,
    openApiDiff: { ... }
  },
  ['intent-db-migration-001']  // Depends on DB migration
);

console.log('Intent:', intent.intentId);
console.log('Conflicts:', conflicts.length);
console.log('Resolution:', conflicts.map(c => c.resolution));
console.log('Lease:', lease?.leaseId);

// Later: Complete the work
await coordination.completeIntent(intent.intentId, {
  version: 'v2.1.0',
  prUrl: 'https://github.com/org/repo/pull/123',
  testsPassed: true
});

// Handle partition
coordination.on('partitioned', async ({ elapsedMs }) => {
  console.log('Partitioned! Pausing new work...');
});

coordination.on('reconnected', async ({ strategy }) => {
  console.log('Reconnected, strategy:', strategy);
});

// Check handoff conflicts (integration)
const { canProceed, conflicts } = await coordination.checkHandoffConflicts(
  'api/payments',
  'modify'
);
*/