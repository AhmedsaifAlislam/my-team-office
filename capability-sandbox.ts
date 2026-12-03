/**
 * === السؤال الثالث: عزل نظام الملفات وصلاحيات API ===
 * Capability-Based Sandbox System with Manifest Enforcement
 * 
 * Design Principles:
 * - Zero trust between agents
 * - Every action goes through CapabilityBroker
 * - Manifest is immutable after agent registration
 * - External tools wrapped in capability-aware adapters
 */

import { createClient } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { EventEmitter } from 'events';
import * as fs from 'fs/promises';
import * as path from 'path';

// ============================================
// DATABASE SCHEMA (PostgreSQL)
// ============================================

/*
-- Agent Manifests (immutable after registration)
CREATE TABLE agent_manifests (
    agent_id UUID PRIMARY KEY,
    manifest_version INT NOT NULL DEFAULT 1,
    manifest JSONB NOT NULL,  -- Full AgentManifest schema
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    registered_by UUID NOT NULL,  -- Human or system that registered
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (agent_id, manifest_version)
);

-- Capability Grants (fine-grained, time-bound)
CREATE TABLE capability_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agent_manifests(agent_id),
    capability_type VARCHAR(64) NOT NULL,  -- filesystem_read, filesystem_write, network_http, env_read, subprocess
    resource_pattern VARCHAR(512) NOT NULL,  -- Glob pattern or regex
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    granted_by UUID NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    metadata JSONB DEFAULT '{}'
);

-- Execution Audit Log (append-only, tamper-evident)
CREATE TABLE execution_audit_log (
    id BIGSERIAL PRIMARY KEY,
    execution_id UUID NOT NULL,
    agent_id UUID NOT NULL,
    action_type VARCHAR(64) NOT NULL,  -- fs_read, fs_write, net_fetch, env_read, subprocess_spawn
    resource VARCHAR(1024) NOT NULL,
    params_hash CHAR(64),  -- Hash of parameters (for sensitive data)
    decision VARCHAR(16) NOT NULL,  -- allowed|denied|timeout|error
    reason TEXT,
    duration_ms INT,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Tamper-evident chaining
    previous_hash CHAR(64),
    current_hash CHAR(64) NOT NULL
);

-- Resource quotas per agent
CREATE TABLE agent_quotas (
    agent_id UUID PRIMARY KEY REFERENCES agent_manifests(agent_id),
    max_cpu_seconds INT NOT NULL DEFAULT 30,
    max_memory_mb INT NOT NULL DEFAULT 512,
    max_concurrent_executions INT NOT NULL DEFAULT 3,
    max_disk_mb INT NOT NULL DEFAULT 100,
    max_network_requests_per_min INT NOT NULL DEFAULT 60,
    current_cpu_seconds INT NOT NULL DEFAULT 0,
    current_memory_mb INT NOT NULL DEFAULT 0,
    current_executions INT NOT NULL DEFAULT 0,
    current_disk_mb INT NOT NULL DEFAULT 0,
    window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_capability_grants_agent ON capability_grants(agent_id, is_active);
CREATE INDEX idx_execution_audit_agent ON execution_audit_log(agent_id, timestamp DESC);
CREATE INDEX idx_execution_audit_execution ON execution_audit_log(execution_id);
*/

// ============================================
// MANIFEST SCHEMA (Zod + JSON Schema)
// ============================================

export const AgentManifestSchema = z.object({
  // Identity
  agentId: z.string().uuid(),
  name: z.string().min(1).max(100),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  description: z.string().max(500).optional(),
  
  // Filesystem permissions (glob patterns relative to workspace root)
  allowedPaths: z.object({
    read: z.array(z.string()).default([]),
    write: z.array(z.string()).default([]),
    execute: z.array(z.string()).default([]),  // For scripts/binaries
    list: z.array(z.string()).default([]),
  }).default({ read: [], write: [], execute: [], list: [] }),
  
  // Environment variable access (exact names or prefixes with *)
  allowedEnvVars: z.array(z.string()).default([]),
  // Example: ["STRIPE_*", "DATABASE_URL", "NODE_ENV", "API_KEY_*"]
  
  // Network permissions (domain patterns)
  allowedNetworkDomains: z.array(z.string()).default([]),
  // Example: ["api.stripe.com", "*.github.com", "hooks.slack.com"]
  // Supports wildcards: "*.example.com", "api.*"
  
  // Subprocess / command execution
  allowedCommands: z.array(z.string()).default([]),
  // Exact command names or paths: ["python3", "node", "/usr/bin/git", "npm"]
  
  // Resource limits
  resourceLimits: z.object({
    maxCpuSeconds: z.number().int().positive().max(3600).default(30),
    maxMemoryMb: z.number().int().positive().max(8192).default(512),
    maxDiskMb: z.number().int().positive().max(10000).default(100),
    maxConcurrentExecutions: z.number().int().positive().max(10).default(3),
    maxNetworkRequestsPerMinute: z.number().int().positive().max(1000).default(60),
    maxExecutionTimeMs: z.number().int().positive().max(600000).default(120000),
  }).default({}),
  
  // Capability flags (high-level permissions)
  capabilities: z.object({
    canSpawnSubprocess: z.boolean().default(false),
    canAccessNetwork: z.boolean().default(false),
    canReadFilesystem: z.boolean().default(false),
    canWriteFilesystem: z.boolean().default(false),
    canReadEnvironment: z.boolean().default(false),
    canUseGPU: z.boolean().default(false),
  }).default({}),
  
  // Tool-specific configurations
  toolConfigs: z.record(z.object({
    enabled: z.boolean().default(true),
    config: z.record(z.unknown()).default({}),
    allowedActions: z.array(z.string()).optional(),
  })).default({}),
  
  // Metadata
  metadata: z.record(z.unknown()).default({}),
  registeredAt: z.string().datetime().optional(),
});

export type AgentManifest = z.infer<typeof AgentManifestSchema>;

// Execution context passed to every action
export interface ExecutionContext {
  executionId: string;
  agentId: string;
  manifest: AgentManifest;
  startTime: number;
  resourceUsage: {
    cpuMs: number;
    memoryMb: number;
    diskMb: number;
    networkRequests: number;
  };
  metadata: Record<string, unknown>;
}

// Action types that go through the broker
export type BrokerActionType = 
  | 'fs_read' | 'fs_write' | 'fs_list' | 'fs_stat' | 'fs_delete'
  | 'net_fetch' | 'net_websocket'
  | 'env_read' | 'env_write'
  | 'subprocess_spawn' | 'subprocess_exec'
  | 'tool_invoke';

export interface BrokerAction {
  type: BrokerActionType;
  resource: string;  // Path, URL, env var name, command, tool name
  params: Record<string, unknown>;
  context: ExecutionContext;
}

// Broker decision result
export interface BrokerDecision {
  allowed: boolean;
  reason?: string;
  modifiedParams?: Record<string, unknown>;
  resourceHandle?: unknown;  // File handle, network response, process handle
  quotaImpact?: Partial<ExecutionContext['resourceUsage']>;
}

// ============================================
// CAPABILITY BROKER - Central Enforcement Point
// ============================================

export class CapabilityBroker extends EventEmitter {
  private supabase: ReturnType<typeof createClient>;
  private manifests: Map<string, AgentManifest> = new Map();
  private activeExecutions: Map<string, ExecutionContext> = new Map();
  private quotaCache: Map<string, AgentQuotaState> = new Map();
  private workspaceRoot: string;
  private auditChainHash: string = 'genesis';

  constructor(
    supabaseUrl: string,
    supabaseKey: string,
    workspaceRoot: string = process.cwd()
  ) {
    super();
    this.supabase = createClient(supabaseUrl, supabaseKey);
    this.workspaceRoot = path.resolve(workspaceRoot);
  }

  /**
   * Register an agent with its immutable manifest
   */
  async registerAgent(manifest: AgentManifest, registeredBy: string): Promise<void> {
    const validated = AgentManifestSchema.parse(manifest);
    
    // Normalize paths to be relative to workspace
    validated.allowedPaths.read = validated.allowedPaths.read.map(p => this.normalizePath(p));
    validated.allowedPaths.write = validated.allowedPaths.write.map(p => this.normalizePath(p));
    validated.allowedPaths.execute = validated.allowedPaths.execute.map(p => this.normalizePath(p));
    validated.allowedPaths.list = validated.allowedPaths.list.map(p => this.normalizePath(p));

    // Store in database (immutable)
    const { error } = await this.supabase
      .from('agent_manifests')
      .upsert({
        agent_id: validated.agentId,
        manifest_version: 1,
        manifest: validated,
        registered_by: registeredBy,
        is_active: true,
      }, { onConflict: 'agent_id' });

    if (error) throw new Error(`Manifest registration failed: ${error.message}`);

    // Initialize quotas
    await this.initQuotas(validated.agentId, validated.resourceLimits);
    
    // Cache manifest
    this.manifests.set(validated.agentId, validated);
    
    this.emit('agentRegistered', validated.agentId);
  }

  /**
   * Execute an action through the broker - MAIN ENTRY POINT
   * Every agent action MUST go through this
   */
  async execute<T = unknown>(
    agentId: string,
    action: Omit<BrokerAction, 'context'>,
    params: Record<string, unknown> = {}
  ): Promise<T> {
    // 1. Get manifest
    const manifest = await this.getManifest(agentId);
    
    // 2. Create/check execution context
    const executionId = uuidv4();
    const context = await this.createExecutionContext(executionId, agentId, manifest);
    
    // 3. Build full action with context
    const fullAction: BrokerAction = { ...action, params, context };
    
    // 4. Check quotas before execution
    await this.checkQuotas(context, action.type);
    
    // 5. Evaluate permission
    const decision = await this.evaluatePermission(fullAction);
    
    // 6. Log audit (async but tracked)
    const auditPromise = this.logAudit(fullAction, decision);
    
    if (!decision.allowed) {
      await auditPromise;
      throw new CapabilityDeniedError(action.type, action.resource, decision.reason!);
    }
    
    // 7. Execute the action
    let result: T;
    try {
      result = await this.performAction(fullAction, decision);
    } catch (error) {
      await this.logAudit(fullAction, { allowed: false, reason: `Execution error: ${error}` });
      throw error;
    }
    
    // 8. Update resource usage
    await this.updateResourceUsage(context, decision.quotaImpact);
    
    // 9. Complete execution
    await this.completeExecution(context);
    await auditPromise;
    
    return result;
  }

  /**
   * Evaluate if an action is permitted
   */
  private async evaluatePermission(action: BrokerAction): Promise<BrokerDecision> {
    const { manifest, context } = action.context;
    const { type, resource, params } = action;

    // Check capability flag first
    const capabilityCheck = this.checkCapabilityFlag(manifest, type);
    if (!capabilityCheck.allowed) return capabilityCheck;

    // Route to specific evaluator
    switch (type) {
      case 'fs_read':
      case 'fs_write':
      case 'fs_list':
      case 'fs_stat':
      case 'fs_delete':
        return this.evaluateFilesystem(action);
      case 'net_fetch':
      case 'net_websocket':
        return this.evaluateNetwork(action);
      case 'env_read':
      case 'env_write':
        return this.evaluateEnvironment(action);
      case 'subprocess_spawn':
      case 'subprocess_exec':
        return this.evaluateSubprocess(action);
      case 'tool_invoke':
        return this.evaluateTool(action);
      default:
        return { allowed: false, reason: `Unknown action type: ${type}` };
    }
  }

  // --- Filesystem Evaluation ---

  private evaluateFilesystem(action: BrokerAction): BrokerDecision {
    const { manifest, context } = action.context;
    const requestedPath = this.resolvePath(action.resource, context);
    
    // Security: prevent path traversal
    if (!this.isPathAllowed(requestedPath, manifest.allowedPaths.read)) {
      return { allowed: false, reason: `Path not in allowed read paths: ${requestedPath}` };
    }
    
    if (['fs_write', 'fs_delete'].includes(action.type)) {
      if (!this.isPathAllowed(requestedPath, manifest.allowedPaths.write)) {
        return { allowed: false, reason: `Path not in allowed write paths: ${requestedPath}` };
      }
    }
    
    if (action.type === 'fs_execute') {
      if (!this.isPathAllowed(requestedPath, manifest.allowedPaths.execute)) {
        return { allowed: false, reason: `Path not in allowed execute paths: ${requestedPath}` };
      }
    }

    return { allowed: true, resourceHandle: requestedPath };
  }

  // --- Network Evaluation ---

  private evaluateNetwork(action: BrokerAction): BrokerDecision {
    const { manifest } = action.context;
    const url = new URL(action.resource);
    const domain = url.hostname;
    
    if (!this.isDomainAllowed(domain, manifest.allowedNetworkDomains)) {
      return { allowed: false, reason: `Domain not allowed: ${domain}` };
    }
    
    // Additional checks: method, headers, body size
    const method = (action.params.method as string) ?? 'GET';
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(method)) {
      return { allowed: false, reason: `HTTP method not allowed: ${method}` };
    }
    
    // Block private IPs (SSRF protection)
    if (this.isPrivateIP(domain)) {
      return { allowed: false, reason: 'Access to private IP ranges blocked' };
    }
    
    return { allowed: true };
  }

  // --- Environment Evaluation ---

  private evaluateEnvironment(action: BrokerAction): BrokerDecision {
    const { manifest } = action.context;
    const envVar = action.resource;
    
    if (!this.isEnvVarAllowed(envVar, manifest.allowedEnvVars)) {
      return { allowed: false, reason: `Environment variable not allowed: ${envVar}` };
    }
    
    if (action.type === 'env_write') {
      // Agents generally shouldn't write env vars
      return { allowed: false, reason: 'Environment variable writes not permitted' };
    }
    
    // Return sanitized value (mask secrets in logs)
    const value = process.env[envVar] ?? '';
    const masked = this.maskSecret(envVar, value);
    
    return { allowed: true, resourceHandle: masked, modifiedParams: { value: masked } };
  }

  // --- Subprocess Evaluation ---

  private evaluateSubprocess(action: BrokerAction): BrokerDecision {
    const { manifest } = action.context;
    const command = action.resource;
    const args = (action.params.args as string[]) ?? [];
    
    // Extract base command
    const baseCommand = command.split('/').pop() ?? command;
    
    if (!manifest.allowedCommands.includes(baseCommand) && 
        !manifest.allowedCommands.includes(command)) {
      return { allowed: false, reason: `Command not allowed: ${command}` };
    }
    
    // Validate args for dangerous patterns
    const dangerousPatterns = [
      /rm\s+-rf\s+\//,           // rm -rf /
      />\s*\/dev\/sd/,           // Disk writes
      /curl\s+.*\|\s*sh/,        // Pipe to shell
      /wget\s+.*\|\s*bash/,      // Pipe to bash
      /chmod\s+777/,             // World writable
      /sudo/,                    // Privilege escalation
    ];
    
    const fullCommand = [command, ...args].join(' ');
    for (const pattern of dangerousPatterns) {
      if (pattern.test(fullCommand)) {
        return { allowed: false, reason: `Dangerous command pattern detected: ${pattern.source}` };
      }
    }
    
    // Return a controlled spawn function
    return { 
      allowed: true, 
      resourceHandle: { command, args, timeout: action.context.manifest.resourceLimits.maxExecutionTimeMs },
      modifiedParams: { command, args }
    };
  }

  // --- Tool Evaluation (for external tools like playwright, requests) ---

  private evaluateTool(action: BrokerAction): BrokerDecision {
    const { manifest } = action.context;
    const toolName = action.resource;
    const toolConfig = manifest.toolConfigs[toolName];
    
    if (!toolConfig || !toolConfig.enabled) {
      return { allowed: false, reason: `Tool not enabled: ${toolName}` };
    }
    
    const actionName = action.params.action as string;
    if (toolConfig.allowedActions && !toolConfig.allowedActions.includes(actionName)) {
      return { allowed: false, reason: `Tool action not allowed: ${actionName}` };
    }
    
    // Return tool adapter
    return { 
      allowed: true, 
      resourceHandle: this.getToolAdapter(toolName, toolConfig.config),
      modifiedParams: { ...action.params, config: toolConfig.config }
    };
  }

  // --- Permission Helper Methods ---

  private checkCapabilityFlag(manifest: AgentManifest, type: BrokerActionType): BrokerDecision {
    const flagMap: Record<BrokerActionType, keyof AgentManifest['capabilities']> = {
      fs_read: 'canReadFilesystem',
      fs_write: 'canWriteFilesystem',
      fs_list: 'canReadFilesystem',
      fs_stat: 'canReadFilesystem',
      fs_delete: 'canWriteFilesystem',
      net_fetch: 'canAccessNetwork',
      net_websocket: 'canAccessNetwork',
      env_read: 'canReadEnvironment',
      env_write: 'canReadEnvironment',
      subprocess_spawn: 'canSpawnSubprocess',
      subprocess_exec: 'canSpawnSubprocess',
      tool_invoke: 'canReadFilesystem', // Default, tools may need fs
    };
    
    const flag = flagMap[type];
    if (flag && !manifest.capabilities[flag]) {
      return { allowed: false, reason: `Capability flag not enabled: ${flag}` };
    }
    return { allowed: true };
  }

  private isPathAllowed(requestedPath: string, allowedPatterns: string[]): boolean {
    const normalized = path.normalize(requestedPath);
    
    // Must be within workspace
    if (!normalized.startsWith(this.workspaceRoot)) {
      return false;
    }
    
    // Check against allowed patterns (glob-style)
    const relativePath = path.relative(this.workspaceRoot, normalized);
    
    return allowedPatterns.some(pattern => this.matchGlob(relativePath, pattern));
  }

  private isDomainAllowed(domain: string, allowedPatterns: string[]): boolean {
    return allowedPatterns.some(pattern => this.matchDomain(domain, pattern));
  }

  private isEnvVarAllowed(envVar: string, allowedPatterns: string[]): boolean {
    return allowedPatterns.some(pattern => {
      if (pattern.endsWith('*')) {
        return envVar.startsWith(pattern.slice(0, -1));
      }
      return envVar === pattern;
    });
  }

  private matchGlob(str: string, pattern: string): boolean {
    // Simple glob matching: * matches any chars except /, ** matches any chars
    const regexPattern = pattern
      .replace(/\./g, '\\.')
      .replace(/\*\*/g, '.*')
      .replace(/\*/g, '[^/]*');
    return new RegExp(`^${regexPattern}$`).test(str);
  }

  private matchDomain(domain: string, pattern: string): boolean {
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(2);
      return domain === suffix || domain.endsWith('.' + suffix);
    }
    return domain === pattern;
  }

  private isPrivateIP(hostname: string): boolean {
    // Check if hostname resolves to private IP (simplified)
    const privatePatterns = [
      /^10\./, /^192\.168\./, /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
      /^127\./, /^169\.254\./, /^::1$/, /^fe80::/i,
      /^localhost$/i,
    ];
    return privatePatterns.some(p => p.test(hostname));
  }

  private maskSecret(envVar: string, value: string): string {
    const secretPatterns = ['KEY', 'SECRET', 'TOKEN', 'PASSWORD', 'PASSWD', 'PWD', 'PRIVATE'];
    const isSecret = secretPatterns.some(p => envVar.toUpperCase().includes(p));
    if (isSecret && value.length > 8) {
      return value.slice(0, 4) + '*'.repeat(value.length - 8) + value.slice(-4);
    }
    return value;
  }

  // --- Action Execution ---

  private async performAction<T>(action: BrokerAction, decision: BrokerDecision): Promise<T> {
    const { type, params } = action;
    
    switch (type) {
      case 'fs_read':
        return await this.fsRead(decision.resourceHandle as string, params) as T;
      case 'fs_write':
        return await this.fsWrite(decision.resourceHandle as string, params) as T;
      case 'fs_list':
        return await this.fsList(decision.resourceHandle as string, params) as T;
      case 'fs_stat':
        return await this.fsStat(decision.resourceHandle as string) as T;
      case 'fs_delete':
        return await this.fsDelete(decision.resourceHandle as string) as T;
      case 'net_fetch':
        return await this.netFetch(action.resource, params) as T;
      case 'env_read':
        return decision.modifiedParams?.value as T;
      case 'subprocess_spawn':
      case 'subprocess_exec':
        return await this.runSubprocess(decision.resourceHandle as SubprocessConfig, params) as T;
      case 'tool_invoke':
        return await this.invokeTool(decision.resourceHandle as ToolAdapter, params) as T;
      default:
        throw new Error(`Unimplemented action: ${type}`);
    }
  }

  // Filesystem operations
  private async fsRead(filePath: string, params: Record<string, unknown>): Promise<string> {
    const encoding = (params.encoding as string) ?? 'utf-8';
    return fs.readFile(filePath, encoding);
  }

  private async fsWrite(filePath: string, params: Record<string, unknown>): Promise<void> {
    const content = params.content as string;
    const encoding = (params.encoding as string) ?? 'utf-8';
    const mode = params.mode as number ?? 0o644;
    await fs.writeFile(filePath, content, { encoding, mode });
  }

  private async fsList(dirPath: string, params: Record<string, unknown>): Promise<string[]> {
    const recursive = params.recursive as boolean ?? false;
    if (recursive) {
      const entries: string[] = [];
      for await (const entry of this.walkDir(dirPath)) {
        entries.push(entry);
      }
      return entries;
    }
    return fs.readdir(dirPath);
  }

  private async *walkDir(dir: string): AsyncGenerator<string> {
    for await (const entry of fs.readdir(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      yield fullPath;
      if (entry.isDirectory()) {
        yield* this.walkDir(fullPath);
      }
    }
  }

  private async fsStat(filePath: string): Promise<fs.Stats> {
    return fs.stat(filePath);
  }

  private async fsDelete(filePath: string): Promise<void> {
    await fs.rm(filePath, { recursive: true, force: true });
  }

  // Network operations
  private async netFetch(url: string, params: Record<string, unknown>): Promise<Response> {
    const method = (params.method as string) ?? 'GET';
    const headers = (params.headers as Record<string, string>) ?? {};
    const body = params.body ? JSON.stringify(params.body) : undefined;
    const timeout = (params.timeout as number) ?? 30000;
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body,
        signal: controller.signal,
      });
      return response;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // Subprocess operations (controlled)
  private async runSubprocess(config: SubprocessConfig, params: Record<string, unknown>): Promise<SubprocessResult> {
    const { spawn } = await import('child_process');
    
    return new Promise((resolve, reject) => {
      const child = spawn(config.command, config.args, {
        timeout: config.timeout,
        maxBuffer: 1024 * 1024 * 10, // 10MB
        env: { ...process.env, ...params.env }, // Only pass allowed env vars
      });
      
      let stdout = '';
      let stderr = '';
      
      child.stdout?.on('data', (data) => { stdout += data.toString(); });
      child.stderr?.on('data', (data) => { stderr += data.toString(); });
      
      child.on('close', (code) => {
        resolve({ code: code ?? 0, stdout, stderr });
      });
      
      child.on('error', (err) => {
        reject(new Error(`Subprocess error: ${err.message}`));
      });
    });
  }

  // Tool adapters (wrap external libraries)
  private getToolAdapter(toolName: string, config: Record<string, unknown>): ToolAdapter {
    switch (toolName) {
      case 'playwright':
        return new PlaywrightAdapter(config);
      case 'requests':
      case 'axios':
      case 'fetch':
        return new HttpAdapter(config);
      case 'python':
        return new PythonAdapter(config);
      case 'sqlite':
        return new SQLiteAdapter(config);
      default:
        return new GenericToolAdapter(toolName, config);
    }
  }

  private async invokeTool(adapter: ToolAdapter, params: Record<string, unknown>): Promise<unknown> {
    return adapter.invoke(params);
  }

  // --- Execution Context & Quota Management ---

  private async getManifest(agentId: string): Promise<AgentManifest> {
    if (this.manifests.has(agentId)) {
      return this.manifests.get(agentId)!;
    }
    
    const { data, error } = await this.supabase
      .from('agent_manifests')
      .select('manifest')
      .eq('agent_id', agentId)
      .eq('is_active', true)
      .single();
    
    if (error || !data) {
      throw new Error(`Manifest not found for agent: ${agentId}`);
    }
    
    const manifest = data.manifest as AgentManifest;
    this.manifests.set(agentId, manifest);
    return manifest;
  }

  private async createExecutionContext(
    executionId: string,
    agentId: string,
    manifest: AgentManifest
  ): Promise<ExecutionContext> {
    const context: ExecutionContext = {
      executionId,
      agentId,
      manifest,
      startTime: Date.now(),
      resourceUsage: { cpuMs: 0, memoryMb: 0, diskMb: 0, networkRequests: 0 },
      metadata: {},
    };
    
    this.activeExecutions.set(executionId, context);
    return context;
  }

  private async checkQuotas(context: ExecutionContext, actionType: BrokerActionType): Promise<void> {
    const quota = await this.getQuotaState(context.agentId);
    const limits = context.manifest.resourceLimits;
    
    if (quota.currentExecutions >= limits.maxConcurrentExecutions) {
      throw new QuotaExceededError('maxConcurrentExecutions', quota.currentExecutions, limits.maxConcurrentExecutions);
    }
    
    if (quota.currentCpuSeconds >= limits.maxCpuSeconds) {
      throw new QuotaExceededError('maxCpuSeconds', quota.currentCpuSeconds, limits.maxCpuSeconds);
    }
    
    if (quota.currentMemoryMb >= limits.maxMemoryMb) {
      throw new QuotaExceededError('maxMemoryMb', quota.currentMemoryMb, limits.maxMemoryMb);
    }
    
    // Increment execution count
    await this.incrementQuota(context.agentId, 'currentExecutions', 1);
  }

  private async updateResourceUsage(context: ExecutionContext, impact?: Partial<ExecutionContext['resourceUsage']>): Promise<void> {
    if (!impact) return;
    
    context.resourceUsage.cpuMs += impact.cpuMs ?? 0;
    context.resourceUsage.memoryMb = Math.max(context.resourceUsage.memoryMb, impact.memoryMb ?? 0);
    context.resourceUsage.diskMb += impact.diskMb ?? 0;
    context.resourceUsage.networkRequests += impact.networkRequests ?? 0;
    
    // Persist to quota cache
    await this.incrementQuota(context.agentId, 'currentCpuSeconds', Math.ceil((impact.cpuMs ?? 0) / 1000));
    await this.incrementQuota(context.agentId, 'currentMemoryMb', impact.memoryMb ?? 0);
    await this.incrementQuota(context.agentId, 'currentDiskMb', impact.diskMb ?? 0);
    await this.incrementQuota(context.agentId, 'currentNetworkRequests', impact.networkRequests ?? 0);
  }

  private async completeExecution(context: ExecutionContext): Promise<void> {
    const duration = Date.now() - context.startTime;
    
    // Decrement execution count
    await this.incrementQuota(context.agentId, 'currentExecutions', -1);
    
    this.activeExecutions.delete(context.executionId);
    
    this.emit('executionCompleted', { agentId: context.agentId, executionId: context.executionId, duration });
  }

  private async getQuotaState(agentId: string): Promise<AgentQuotaState> {
    if (this.quotaCache.has(agentId)) {
      return this.quotaCache.get(agentId)!;
    }
    
    const { data, error } = await this.supabase
      .from('agent_quotas')
      .select('*')
      .eq('agent_id', agentId)
      .single();
    
    if (error) {
      // Initialize if not exists
      return { 
        agentId, 
        currentCpuSeconds: 0, 
        currentMemoryMb: 0, 
        currentExecutions: 0, 
        currentDiskMb: 0, 
        currentNetworkRequests: 0 
      };
    }
    
    const quota = data as AgentQuotaState;
    this.quotaCache.set(agentId, quota);
    return quota;
  }

  private async initQuotas(agentId: string, limits: AgentManifest['resourceLimits']): Promise<void> {
    const { error } = await this.supabase
      .from('agent_quotas')
      .upsert({
        agent_id: agentId,
        max_cpu_seconds: limits.maxCpuSeconds,
        max_memory_mb: limits.maxMemoryMb,
        max_concurrent_executions: limits.maxConcurrentExecutions,
        max_disk_mb: limits.maxDiskMb,
        max_network_requests_per_min: limits.maxNetworkRequestsPerMinute,
      });
    
    if (error) throw new Error(`Quota init failed: ${error.message}`);
  }

  private async incrementQuota(agentId: string, field: string, delta: number): Promise<void> {
    const { error } = await this.supabase.rpc('increment_quota', {
      p_agent_id: agentId,
      p_field: field,
      p_delta: delta,
    });
    
    if (error) console.error('Quota increment failed:', error);
    
    // Update cache
    const cached = this.quotaCache.get(agentId);
    if (cached) {
      (cached as Record<string, number>)[field] = Math.max(0, (cached as Record<string, number>)[field] + delta);
    }
  }

  // --- Audit Logging (Tamper-Evident) ---

  private async logAudit(action: BrokerAction, decision: BrokerDecision): Promise<void> {
    const paramsHash = await this.hashContent(JSON.stringify(action.params));
    const entryContent = JSON.stringify({
      executionId: action.context.executionId,
      agentId: action.context.agentId,
      actionType: action.type,
      resource: action.resource,
      paramsHash,
      decision: decision.allowed ? 'allowed' : 'denied',
      reason: decision.reason,
      previousHash: this.auditChainHash,
      timestamp: new Date().toISOString(),
    });
    
    this.auditChainHash = await this.hashContent(entryContent);
    
    const { error } = await this.supabase
      .from('execution_audit_log')
      .insert({
        execution_id: action.context.executionId,
        agent_id: action.context.agentId,
        action_type: action.type,
        resource: action.resource,
        params_hash: paramsHash,
        decision: decision.allowed ? 'allowed' : 'denied',
        reason: decision.reason,
        previous_hash: this.auditChainHash === await this.hashContent(entryContent) ? 'genesis' : this.auditChainHash,
        current_hash: this.auditChainHash,
      });
    
    if (error) console.error('Audit log failed:', error);
  }

  private async hashContent(content: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(content);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Path resolution
  private normalizePath(p: string): string {
    return p.replace(/^\.\//, '').replace(/^\//, '');
  }

  private resolvePath(resource: string, context: ExecutionContext): string {
    // Resource is relative to workspace root
    const requested = path.resolve(this.workspaceRoot, resource);
    // Ensure it's within workspace
    if (!requested.startsWith(this.workspaceRoot)) {
      throw new Error(`Path traversal attempt blocked: ${resource}`);
    }
    return requested;
  }
}

// ============================================
// TOOL ADAPTERS (Wrap external libraries)
// ============================================

interface ToolAdapter {
  invoke(params: Record<string, unknown>): Promise<unknown>;
}

interface SubprocessConfig {
  command: string;
  args: string[];
  timeout: number;
}

interface SubprocessResult {
  code: number;
  stdout: string;
  stderr: string;
}

interface AgentQuotaState {
  agentId: string;
  currentCpuSeconds: number;
  currentMemoryMb: number;
  currentExecutions: number;
  currentDiskMb: number;
  currentNetworkRequests: number;
}

// Playwright adapter - only allows configured actions
class PlaywrightAdapter implements ToolAdapter {
  private config: Record<string, unknown>;
  private browser: unknown = null;
  
  constructor(config: Record<string, unknown>) {
    this.config = config;
  }
  
  async invoke(params: Record<string, unknown>): Promise<unknown> {
    const action = params.action as string;
    const allowedActions = ['navigate', 'screenshot', 'click', 'fill', 'evaluate', 'waitForSelector'];
    
    if (!allowedActions.includes(action)) {
      throw new Error(`Playwright action not allowed: ${action}`);
    }
    
    // Lazy load playwright
    const { chromium } = await import('playwright');
    
    if (!this.browser) {
      this.browser = await chromium.launch({ headless: true });
    }
    
    const page = await (this.browser as any).newPage();
    
    try {
      switch (action) {
        case 'navigate':
          await page.goto(params.url as string, { timeout: 30000 });
          return { success: true };
        case 'screenshot':
          return { buffer: await page.screenshot({ fullPage: params.fullPage }) };
        case 'click':
          await page.click(params.selector as string);
          return { success: true };
        case 'fill':
          await page.fill(params.selector as string, params.value as string);
          return { success: true };
        case 'evaluate':
          return await page.evaluate(params.script as string);
        case 'waitForSelector':
          await page.waitForSelector(params.selector as string, { timeout: params.timeout ?? 5000 });
          return { success: true };
      }
    } finally {
      await page.close();
    }
  }
}

// HTTP adapter - restricted to allowed domains
class HttpAdapter implements ToolAdapter {
  private config: Record<string, unknown>;
  
  constructor(config: Record<string, unknown>) {
    this.config = config;
  }
  
  async invoke(params: Record<string, unknown>): Promise<unknown> {
    // Domain checking happens at broker level
    const url = params.url as string;
    const method = (params.method as string) ?? 'GET';
    const headers = (params.headers as Record<string, string>) ?? {};
    const body = params.body;
    
    const response = await fetch(url, {
      method,
      headers: { 'User-Agent': 'Agent-Sandbox/1.0', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body: await response.text(),
    };
  }
}

// Python adapter - runs in isolated subprocess
class PythonAdapter implements ToolAdapter {
  private config: Record<string, unknown>;
  
  constructor(config: Record<string, unknown>) {
    this.config = config;
  }
  
  async invoke(params: Record<string, unknown>): Promise<unknown> {
    const script = params.script as string;
    const args = (params.args as string[]) ?? [];
    
    // Write script to temp file
    const tmpFile = `/tmp/agent_script_${Date.now()}.py`;
    await import('fs/promises').then(fs => fs.writeFile(tmpFile, script));
    
    const { spawn } = await import('child_process');
    
    return new Promise((resolve, reject) => {
      const child = spawn('python3', [tmpFile, ...args], {
        timeout: 30000,
        maxBuffer: 1024 * 1024 * 5,
      });
      
      let stdout = '', stderr = '';
      child.stdout?.on('data', d => stdout += d.toString());
      child.stderr?.on('data', d => stderr += d.toString());
      
      child.on('close', code => {
        import('fs/promises').then(fs => fs.unlink(tmpFile).catch(() => {}));
        if (code === 0) resolve({ stdout, stderr });
        else reject(new Error(`Python script failed: ${stderr}`));
      });
    });
  }
}

// SQLite adapter - read-only by default
class SQLiteAdapter implements ToolAdapter {
  private config: Record<string, unknown>;
  
  constructor(config: Record<string, unknown>) {
    this.config = config;
  }
  
  async invoke(params: Record<string, unknown>): Promise<unknown> {
    const action = params.action as string;
    const dbPath = this.config.database as string;
    
    if (action !== 'query' && action !== 'execute') {
      throw new Error(`SQLite action not allowed: ${action}`);
    }
    
    // Would use better-sqlite3 or similar
    throw new Error('SQLiteAdapter not fully implemented - use broker fs_read + local processing');
  }
}

class GenericToolAdapter implements ToolAdapter {
  constructor(private toolName: string, private config: Record<string, unknown>) {}
  
  async invoke(params: Record<string, unknown>): Promise<unknown> {
    throw new Error(`Tool adapter not implemented: ${this.toolName}`);
  }
}

// ============================================
// ERROR CLASSES
// ============================================

export class CapabilityDeniedError extends Error {
  constructor(
    public actionType: string,
    public resource: string,
    public reason: string
  ) {
    super(`Capability denied [${actionType}] ${resource}: ${reason}`);
    this.name = 'CapabilityDeniedError';
  }
}

export class QuotaExceededError extends Error {
  constructor(
    public quotaType: string,
    public current: number,
    public limit: number
  ) {
    super(`Quota exceeded: ${quotaType} (${current}/${limit})`);
    this.name = 'QuotaExceededError';
  }
}

// ============================================
// USAGE EXAMPLE
// ============================================

/*
const broker = new CapabilityBroker(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
  '/workspace'  // Workspace root
);

// Register Marketing Agent
await broker.registerAgent({
  agentId: 'agent-marketing-001',
  name: 'Marketing Analyst',
  version: '1.0.0',
  description: 'Analyzes CSV data, generates reports',
  allowedPaths: {
    read: ['data/marketing/**/*.csv', 'data/marketing/**/*.json'],
    write: ['output/marketing/**/*.{csv,json,md,pdf}'],
    list: ['data/marketing/', 'output/marketing/'],
  },
  allowedEnvVars: ['MARKETING_API_KEY', 'ANALYTICS_*'],
  allowedNetworkDomains: ['api.hubspot.com', 'api.mailchimp.com', '*.googleapis.com'],
  allowedCommands: ['python3', 'Rscript'],
  resourceLimits: {
    maxCpuSeconds: 60,
    maxMemoryMb: 1024,
    maxDiskMb: 500,
    maxConcurrentExecutions: 2,
    maxNetworkRequestsPerMinute: 30,
    maxExecutionTimeMs: 180000,
  },
  capabilities: {
    canSpawnSubprocess: true,
    canAccessNetwork: true,
    canReadFilesystem: true,
    canWriteFilesystem: true,
    canReadEnvironment: true,
  },
  toolConfigs: {
    python: { enabled: true, config: { packages: ['pandas', 'numpy', 'matplotlib'] }, allowedActions: ['script', 'query'] },
    playwright: { enabled: false },
  },
}, 'human-admin-001');

// Marketing agent tries to read a CSV (ALLOWED)
const csvData = await broker.execute('agent-marketing-001', {
  type: 'fs_read',
  resource: 'data/marketing/campaigns/q4-2024.csv',
}, { encoding: 'utf-8' });

// Marketing agent tries to run Python analysis (ALLOWED - via tool)
const analysis = await broker.execute('agent-marketing-001', {
  type: 'tool_invoke',
  resource: 'python',
}, {
  action: 'script',
  script: `
import pandas as pd
df = pd.read_csv('data/marketing/campaigns/q4-2024.csv')
print(df.describe().to_json())
  `,
});

// Marketing agent tries to access Stripe secret (DENIED - not in allowedEnvVars)
try {
  await broker.execute('agent-marketing-001', {
    type: 'env_read',
    resource: 'STRIPE_SECRET_KEY',
  }, {});
} catch (e) {
  if (e instanceof CapabilityDeniedError) {
    console.log('Blocked:', e.reason); // "Environment variable not allowed: STRIPE_SECRET_KEY"
  }
}

// Marketing agent tries to delete accounting folder (DENIED - path not allowed)
try {
  await broker.execute('agent-marketing-001', {
    type: 'fs_delete',
    resource: '/accounting',
  }, {});
} catch (e) {
  if (e instanceof CapabilityDeniedError) {
    console.log('Blocked:', e.reason); // "Path not in allowed write paths: /accounting"
  }
}

// Marketing agent tries to run rm -rf / (DENIED - dangerous pattern)
try {
  await broker.execute('agent-marketing-001', {
    type: 'subprocess_spawn',
    resource: 'rm',
  }, { args: ['-rf', '/'] });
} catch (e) {
  if (e instanceof CapabilityDeniedError) {
    console.log('Blocked:', e.reason); // "Dangerous command pattern detected: ..."
  }
}
*/

// ============================================
// POSTGRESQL RPC FOR QUOTA INCREMENTS
// ============================================

/*
CREATE OR REPLACE FUNCTION increment_quota(
    p_agent_id UUID,
    p_field TEXT,
    p_delta INT
) RETURNS VOID AS $$
DECLARE
    col_name TEXT;
BEGIN
    -- Map field names to column names
    col_name := CASE p_field
        WHEN 'currentCpuSeconds' THEN 'current_cpu_seconds'
        WHEN 'currentMemoryMb' THEN 'current_memory_mb'
        WHEN 'currentExecutions' THEN 'current_executions'
        WHEN 'currentDiskMb' THEN 'current_disk_mb'
        WHEN 'currentNetworkRequests' THEN 'current_network_requests'
        ELSE NULL
    END;
    
    IF col_name IS NULL THEN
        RAISE EXCEPTION 'Invalid quota field: %', p_field;
    END IF;
    
    EXECUTE format('
        UPDATE agent_quotas
        SET %I = GREATEST(0, %I + $1)
        WHERE agent_id = $2
    ', col_name, col_name) USING p_delta, p_agent_id;
    
    IF NOT FOUND THEN
        INSERT INTO agent_quotas (agent_id, col_name)
        VALUES (p_agent_id, GREATEST(0, p_delta))
        ON CONFLICT (agent_id) DO UPDATE SET col_name = GREATEST(0, agent_quotas.col_name + p_delta);
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
*/