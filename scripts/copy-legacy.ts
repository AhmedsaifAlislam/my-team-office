import { LEGACY_TO_CANONICAL } from '../src/lib/auth/identity-maps';
import { createClient } from '@libsql/client';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Copies legacy rows from DATABASE_PATH into the canonical DATABASE_URL.
 *
 * The source is opened as a separate local SQLite client and is never written.
 * The target may be a local SQLite file or a remote libSQL database.
 * INSERT OR IGNORE and deterministic desk IDs make interrupted/repeated copies
 * safe to resume. Legacy tables are deliberately retained.
 */

type CopySpec = {
  target: string;
  source: string;
  targetColumns: string[];
  select: string[] | ((sourceColumns: Set<string>) => string[]);
};

const COPIES: CopySpec[] = [
  {
    target: 'discussions_v2',
    source: 'discussions_v2',
    targetColumns: ['id', 'topic', 'context_source', 'location_zone', 'status', 'current_phase', 'initiator_id', 'created_at', 'updated_at'],
    select: ['id', 'topic', 'context_source', 'location_zone', 'status', 'current_phase', 'initiator_id', 'created_at', 'updated_at'],
  },
  {
    target: 'discussion_messages_v2',
    source: 'discussion_messages_v2',
    targetColumns: ['id', 'discussion_id', 'agent_id', 'reply_to_message_id', 'role', 'phase', 'stance', 'content', 'risks_found', 'seq', 'created_at'],
    select: (columns) => [
      'id', 'discussion_id', 'agent_id', 'reply_to_message_id',
      columns.has('role') ? "COALESCE(role, 'agent')" : "'agent'",
      'phase', 'stance', 'content', "COALESCE(risks_found, '[]')",
      columns.has('seq') ? 'COALESCE(seq, 0)' : '0', 'created_at',
    ],
  },
  {
    target: 'proposals_v2',
    source: 'proposals_v2',
    targetColumns: ['id', 'discussion_id', 'title', 'summary', 'critique_notes', 'proposed_by_agent_ids', 'target_path', 'decision_status', 'saif_note', 'created_at', 'updated_at'],
    select: ['id', 'discussion_id', 'title', 'summary', 'critique_notes', 'proposed_by_agent_ids', 'target_path', "COALESCE(decision_status, 'pending_saif')", 'saif_note', 'created_at', 'updated_at'],
  },
  {
    target: 'agent_window_preferences_v2',
    source: 'agent_window_preferences_v2',
    targetColumns: ['id', 'agent_id', 'window_id', 'visible', 'sort_order', 'collapsed', 'updated_at'],
    select: ['id', 'agent_id', 'window_id', 'visible', 'sort_order', 'collapsed', 'updated_at'],
  },
  {
    target: 'windows_v2',
    source: 'windows_v2',
    targetColumns: ['id', 'user_id', 'type', 'title', 'bounds', 'state', 'metadata', 'created_at', 'updated_at'],
    select: ['id', 'user_id', 'type', 'title', 'bounds', "COALESCE(state, 'open')", 'metadata', 'created_at', 'updated_at'],
  },
  {
    target: 'tasks_v2',
    source: 'tasks_v2',
    targetColumns: ['id', 'title', 'description', 'project', 'assignee_id', 'status', 'priority', 'due_at', 'created_by', 'evidence', 'next_action', 'created_at', 'updated_at', 'completed_at'],
    select: ['id', 'title', 'description', 'project', 'assignee_id', `CASE upper(COALESCE(status, 'INBOX'))
      WHEN 'TODO' THEN 'INBOX'
      WHEN 'PENDING' THEN 'INBOX'
      WHEN 'NEW' THEN 'INBOX'
      WHEN 'COMPLETED' THEN 'DONE'
      WHEN 'COMPLETE' THEN 'DONE'
      WHEN 'IN PROGRESS' THEN 'IN_PROGRESS'
      WHEN 'CANCELED' THEN 'CANCELLED'
      ELSE upper(COALESCE(status, 'INBOX'))
    END`, `CASE lower(COALESCE(priority, 'medium'))
      WHEN 'normal' THEN 'medium'
      WHEN 'critical' THEN 'urgent'
      ELSE lower(COALESCE(priority, 'medium'))
    END`, 'due_at', "COALESCE(created_by, 'legacy')", 'evidence', 'next_action', 'created_at', 'updated_at', 'completed_at'],
  },
  {
    target: 'tasks_v2',
    source: 'tasks',
    targetColumns: ['id', 'title', 'description', 'project', 'assignee_id', 'status', 'priority', 'due_at', 'created_by', 'evidence', 'next_action', 'created_at', 'updated_at'],
    select: ['id', 'title', 'description', 'project', 'assignee_id', `CASE upper(COALESCE(status, 'INBOX'))
      WHEN 'TODO' THEN 'INBOX'
      WHEN 'PENDING' THEN 'INBOX'
      WHEN 'NEW' THEN 'INBOX'
      WHEN 'COMPLETED' THEN 'DONE'
      WHEN 'COMPLETE' THEN 'DONE'
      WHEN 'IN PROGRESS' THEN 'IN_PROGRESS'
      WHEN 'CANCELED' THEN 'CANCELLED'
      ELSE upper(COALESCE(status, 'INBOX'))
    END`, `CASE lower(COALESCE(priority, 'medium'))
      WHEN 'normal' THEN 'medium'
      WHEN 'critical' THEN 'urgent'
      ELSE lower(COALESCE(priority, 'medium'))
    END`, 'due_at', "COALESCE(created_by, 'legacy')", 'evidence', 'next_action', 'created_at', 'updated_at'],
  },
  {
    target: 'channels_v2',
    source: 'channels',
    targetColumns: ['id', 'type', 'name', 'participant_ids', 'created_at'],
    select: ['id', 'type', 'name', "COALESCE(participant_ids, '[]')", 'created_at'],
  },
  {
    target: 'messages_v2',
    source: 'messages',
    targetColumns: ['id', 'channel_id', 'sender_type', 'sender_id', 'content', 'meta', 'seq', 'created_at'],
    select: (columns) => ['id', 'channel_id', 'sender_type', 'sender_id', 'content', 'meta', columns.has('seq') ? 'COALESCE(seq, 0)' : '0', 'created_at'],
  },
  {
    target: 'inbox_items_v2',
    source: 'inbox_items',
    targetColumns: ['id', 'source', 'raw_text', 'attachments', 'structured', 'best_serial_image', 'status', 'error', 'created_at', 'processed_at'],
    select: ['id', 'source', 'raw_text', "COALESCE(attachments, '[]')", "COALESCE(structured, '[]')", 'best_serial_image', 'status', 'error', 'created_at', 'processed_at'],
  },
  {
    target: 'orders_v2',
    source: 'orders',
    targetColumns: ['id', 'inbox_id', 'order_ref', 'erp_order_id', 'customer_name', 'phone', 'address', 'device_type', 'brand', 'model', 'serial', 'serial2', 'production_date', 'warranty_status', 'complaint', 'technician', 'parts', 'cost', 'status', 'confidence', 'missing_fields', 'conflicts', 'maintenance_result', 'erp_payload', 'injection_result', 'raw_text', 'auto_approve', 'created_at', 'updated_at'],
    select: ['id', 'inbox_id', 'order_ref', 'erp_order_id', 'customer_name', 'phone', 'address', 'device_type', 'brand', 'model', 'serial', 'serial2', 'production_date', 'warranty_status', 'complaint', 'technician', 'parts', 'cost', "COALESCE(status, 'draft')", 'COALESCE(confidence, 0)', "COALESCE(missing_fields, '[]')", "COALESCE(conflicts, '[]')", 'maintenance_result', 'erp_payload', 'injection_result', 'raw_text', 'COALESCE(auto_approve, 0)', 'created_at', 'updated_at'],
  },
  {
    target: 'approvals_v2',
    source: 'approvals',
    targetColumns: ['id', 'type', 'order_id', 'agent_id', 'payload', 'risk', 'status', 'decided_by', 'decided_at', 'note', 'created_at'],
    select: ['id', 'type', 'order_id', 'agent_id', "COALESCE(payload, '{}')", "COALESCE(risk, 'medium')", "COALESCE(status, 'pending')", 'decided_by', 'decided_at', 'note', 'created_at'],
  },
  {
    target: 'memories_v2',
    source: 'memories',
    targetColumns: ['id', 'agent_id', 'kind', 'content', 'importance', 'embedding', 'order_id', 'source', 'source_ref', 'visibility', 'tags', 'content_hash', 'expires_at', 'deleted_at', 'created_at', 'updated_at', 'last_accessed_at'],
    select: (columns) => [
      'id', 'agent_id', 'kind', 'content', 'COALESCE(importance, 5)', 'embedding', 'order_id',
      columns.has('source') ? "COALESCE(source, 'manual')" : "'manual'",
      columns.has('source_ref') ? 'source_ref' : 'NULL',
      columns.has('visibility') ? "COALESCE(visibility, 'private')" : "'private'",
      columns.has('tags') ? "COALESCE(tags, '[]')" : "'[]'",
      columns.has('content_hash') ? 'content_hash' : 'NULL',
      columns.has('expires_at') ? 'expires_at' : 'NULL',
      columns.has('deleted_at') ? 'deleted_at' : 'NULL',
      'created_at',
      columns.has('updated_at') ? 'COALESCE(updated_at, created_at)' : 'created_at',
      'last_accessed_at',
    ],
  },
  {
    target: 'audit_log_v2',
    source: 'audit_log',
    targetColumns: ['id', 'actor', 'action', 'target', 'details', 'created_at'],
    select: ['id', 'actor', 'action', 'target', 'details', 'created_at'],
  },
  {
    target: 'usage_v2',
    source: 'usage',
    targetColumns: ['id', 'agent_id', 'model', 'prompt_tokens', 'completion_tokens', 'cost_usd', 'created_at'],
    select: ['id', 'agent_id', "COALESCE(model, 'unknown')", 'COALESCE(prompt_tokens, 0)', 'COALESCE(completion_tokens, 0)', 'COALESCE(cost_usd, 0)', 'created_at'],
  },
  {
    target: 'settings_v2',
    source: 'settings',
    targetColumns: ['key', 'value'],
    select: ['key', 'value'],
  },
  {
    target: 'bridge_jobs_v2',
    source: 'bridge_jobs',
    targetColumns: ['id', 'type', 'status', 'payload', 'result', 'error', 'created_at', 'updated_at'],
    select: ['id', 'type', "COALESCE(status, 'pending')", "COALESCE(payload, '{}')", 'result', 'error', 'created_at', 'updated_at'],
  },
];

type LegacyRow = Record<string, unknown>;

function localDatabasePath(value: string): string {
  if (value.startsWith('file://')) return fileURLToPath(new URL(value));
  if (value.includes('://')) throw new Error('DATABASE_PATH must point to a local SQLite file, not a remote URL.');
  return resolve(process.cwd(), value.replace(/^file:/, ''));
}

function targetLocalPath(databaseUrl: string): string | null {
  if (!databaseUrl.startsWith('file:')) return null;
  return localDatabasePath(databaseUrl);
}

function textValue(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function numberValue(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Math.round(Number(value));
  return fallback;
}

async function allocateDeskPosition(
  targetClient: ReturnType<typeof createClient>,
  preferredX: number | null,
  preferredY: number | null,
  fallbackIndex: number,
): Promise<{ x: number; y: number }> {
  const existingRows = await targetClient.execute('SELECT x, y FROM desks_v2');
  const occupied = existingRows.rows.map((row) => ({
    x: numberValue(row.x, 50),
    y: numberValue(row.y, 160),
  }));
  const collides = (x: number, y: number) =>
    occupied.some((desk) => Math.abs(desk.x - x) < 60 && Math.abs(desk.y - y) < 42);
  const inBounds = (x: number, y: number) => x >= 50 && x <= 192 && y >= 160 && y <= 356;

  if (preferredX !== null && preferredY !== null &&
      inBounds(preferredX, preferredY) && !collides(preferredX, preferredY)) {
    return { x: preferredX, y: preferredY };
  }

  for (let slot = 0; slot < 15; slot += 1) {
    const x = 50 + (slot % 3) * 70;
    const y = 160 + Math.floor(slot / 3) * 42;
    if (!collides(x, y)) return { x, y };
  }

  // Preserve the record even if the current visual floor is at capacity.
  const fallbackX = preferredX ?? 50 + (fallbackIndex % 3) * 70;
  const fallbackY = preferredY ?? 160 + Math.floor(fallbackIndex / 3) * 42;
  console.warn('[db:copy] Office floor has no free canonical slot; preserving coordinates for later layout expansion.');
  return { x: fallbackX, y: fallbackY };
}

function roleCodeForLegacy(row: LegacyRow, id: string, name: string): string {
  const raw = textValue(row.role_code ?? row.roleCode ?? row.role, '').toLowerCase().replace(/[\s-]+/g, '_');
  const aliases: Record<string, string> = {
    ops_lead: 'OPS_LEAD',
    ops_manager: 'OPS_MANAGER',
    elaraby_sys: 'ELARABY_SYS',
    sultan_ops: 'ELARABY_SYS',
    sys_engineer: 'SYSTEMS_ENGINEER',
    systems_engineer: 'SYSTEMS_ENGINEER',
    idea_scout: 'IDEA_SCOUT',
    app_auditor: 'APP_AUDITOR',
  };
  if (aliases[raw]) return aliases[raw];
  if (id === 'ops' || id === 'agent-nour' || name.includes('نور')) return 'OPS_LEAD';
  if (id === 'sultan' || id === 'agent-khalifa' || name.includes('خليفة')) return 'ELARABY_SYS';
  if (id === 'agent-zein' || name.includes('زين')) return 'IDEA_SCOUT';
  if (id === 'agent-momen' || name.includes('مؤمن')) return 'APP_AUDITOR';
  return 'CUSTOM_AGENT';
}

const AGENT_REFERENCE_COLUMNS = new Set([
  'agent_id', 'assignee_id', 'initiator_id', 'user_id',
  'created_by', 'decided_by', 'sender_id', 'actor',
]);
const AGENT_REFERENCE_ARRAY_COLUMNS = new Set(['participant_ids', 'proposed_by_agent_ids']);

function canonicalizeAgentReference(value: string): string {
  if (LEGACY_TO_CANONICAL[value]) return LEGACY_TO_CANONICAL[value];
  if (value.startsWith('agent:')) {
    const rawId = value.slice('agent:'.length);
    const canonicalId = LEGACY_TO_CANONICAL[rawId];
    return canonicalId ? `agent:${canonicalId}` : value;
  }
  return value;
}

function canonicalizeCopiedValue(column: string, value: unknown): unknown {
  if (typeof value !== 'string') return value;
  if (AGENT_REFERENCE_COLUMNS.has(column)) return canonicalizeAgentReference(value);
  if (AGENT_REFERENCE_ARRAY_COLUMNS.has(column)) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return JSON.stringify(parsed.map((item) =>
          typeof item === 'string' ? canonicalizeAgentReference(item) : item
        ));
      }
    } catch {
      // Preserve malformed legacy JSON exactly; it must not be silently discarded.
    }
  }
  return value;
}

async function copyRows(
  sourceClient: ReturnType<typeof createClient>,
  targetClient: ReturnType<typeof createClient>,
  existingSource: Set<string>,
  existingTarget: Set<string>,
  spec: CopySpec,
): Promise<number> {
  if (!existingSource.has(spec.source) || !existingTarget.has(spec.target)) return 0;

  const tableInfo = await sourceClient.execute(`PRAGMA table_info(\`${spec.source}\`)`);
  const sourceColumns = new Set(tableInfo.rows.map((row) => String(row.name)));
  const selectExpressions = typeof spec.select === 'function' ? spec.select(sourceColumns) : spec.select;
  const selected = selectExpressions.map((expression, index) => `${expression} AS "c${index}"`).join(', ');
  const rows = await sourceClient.execute(`SELECT ${selected} FROM \`${spec.source}\``);
  if (!rows.rows.length) return 0;

  const columns = spec.targetColumns.map((column) => `\`${column}\``).join(', ');
  const placeholders = spec.targetColumns.map(() => '?').join(', ');
  const insertSql = `INSERT OR IGNORE INTO \`${spec.target}\` (${columns}) VALUES (${placeholders})`;
  let copied = 0;

  for (const row of rows.rows) {
    const args = spec.targetColumns.map((column, index) => canonicalizeCopiedValue(
      column,
      (row as Record<string, unknown>)[`c${index}`],
    ) as never);
    const result = await targetClient.execute({ sql: insertSql, args });
    copied += result.rowsAffected;
  }
  return copied;
}

async function copyActivityRows(
  sourceClient: ReturnType<typeof createClient>,
  targetClient: ReturnType<typeof createClient>,
  sourceTable: 'activity_events_v2' | 'agent_activities_v2',
  idPrefix: string,
): Promise<number> {
  const tableInfo = await sourceClient.execute(`PRAGMA table_info(\`${sourceTable}\`)`);
  const sourceColumns = new Set(tableInfo.rows.map((row) => String(row.name)));
  if (!sourceColumns.has('id')) return 0;

  const rows = await sourceClient.execute(`SELECT * FROM \`${sourceTable}\``);
  const knownAgentsResult = await targetClient.execute('SELECT id FROM agents_v2');
  const knownAgents = new Set(knownAgentsResult.rows.map((row) => String(row.id)));
  let copied = 0;

  for (const raw of rows.rows) {
    const row = raw as unknown as LegacyRow;
    const rawId = textValue(row.id, '');
    if (!rawId) continue;

    const sourceAgentId = typeof row.agent_id === 'string' ? row.agent_id : '';
    const canonicalId = LEGACY_TO_CANONICAL[sourceAgentId] ?? sourceAgentId;
    const agentIdValue = canonicalId && knownAgents.has(canonicalId) ? canonicalId : null;
    const eventKind = textValue(row.kind, 'legacy_activity');
    const eventType = sourceTable === 'agent_activities_v2'
      ? eventKind
      : textValue(row.event_type, eventKind);
    const riskLevel = textValue(row.risk_level, 'low');
    const existingPayload = typeof row.payload_json === 'string' ? row.payload_json : null;
    const payload = existingPayload ?? JSON.stringify({ riskLevel, ...(sourceAgentId && sourceAgentId !== agentIdValue ? { legacyAgentId: sourceAgentId } : {}) });
    const id = `${idPrefix}${rawId}`;

    const result = await targetClient.execute({
      sql: `INSERT OR IGNORE INTO activity_events_v2 (
        id, agent_id, event_type, zone, kind, summary, payload_json,
        risk_level, correlation_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        agentIdValue,
        eventType,
        typeof row.zone === 'string' ? row.zone : null,
        sourceColumns.has('kind') ? eventKind : null,
        textValue(row.summary, 'Legacy activity'),
        payload,
        riskLevel,
        typeof row.correlation_id === 'string' ? row.correlation_id : null,
        textValue(row.created_at, new Date().toISOString()),
      ],
    });
    copied += result.rowsAffected;
  }

  return copied;
}

async function canonicalizeAgentReferences(
  targetClient: ReturnType<typeof createClient>,
  targetTables: Set<string>,
): Promise<number> {
  const directColumns: Array<{ table: string; column: string }> = [
    { table: 'discussions_v2', column: 'initiator_id' },
    { table: 'discussion_messages_v2', column: 'agent_id' },
    { table: 'agent_window_preferences_v2', column: 'agent_id' },
    { table: 'windows_v2', column: 'user_id' },
    { table: 'tasks_v2', column: 'assignee_id' },
    { table: 'tasks_v2', column: 'created_by' },
    { table: 'approvals_v2', column: 'agent_id' },
    { table: 'approvals_v2', column: 'decided_by' },
    { table: 'memories_v2', column: 'agent_id' },
    { table: 'usage_v2', column: 'agent_id' },
    { table: 'messages_v2', column: 'sender_id' },
  ];
  let changed = 0;

  for (const [legacyId, canonicalId] of Object.entries(LEGACY_TO_CANONICAL)) {
    if (legacyId === canonicalId) continue;
    const canonical = await targetClient.execute({
      sql: 'SELECT id FROM agents_v2 WHERE id = ? LIMIT 1',
      args: [canonicalId],
    });
    if (!canonical.rows.length) continue;

    if (targetTables.has('desks_v2')) {
      const canonicalDesk = await targetClient.execute({
        sql: 'SELECT id FROM desks_v2 WHERE agent_id = ? LIMIT 1',
        args: [canonicalId],
      });
      if (!canonicalDesk.rows.length) {
        const migratedDesk = await targetClient.execute({
          sql: 'UPDATE desks_v2 SET agent_id = ? WHERE agent_id = ?',
          args: [canonicalId, legacyId],
        });
        changed += migratedDesk.rowsAffected;
      }
    }

    for (const spec of directColumns) {
      if (!targetTables.has(spec.table)) continue;
      const info = await targetClient.execute(`PRAGMA table_info(${quoteIdentifier(spec.table)})`);
      if (!info.rows.some((row) => String(row.name) === spec.column)) continue;
      const result = await targetClient.execute({
        sql: `UPDATE ${quoteIdentifier(spec.table)} SET ${quoteIdentifier(spec.column)} = ? WHERE ${quoteIdentifier(spec.column)} = ?`,
        args: [canonicalId, legacyId],
      });
      changed += result.rowsAffected;
    }

    if (targetTables.has('audit_log_v2')) {
      for (const [oldActor, newActor] of [[legacyId, canonicalId], [`agent:${legacyId}`, `agent:${canonicalId}`]]) {
        const result = await targetClient.execute({
          sql: 'UPDATE audit_log_v2 SET actor = ? WHERE actor = ?',
          args: [newActor, oldActor],
        });
        changed += result.rowsAffected;
      }
    }

    for (const jsonSpec of [
      { table: 'channels_v2', column: 'participant_ids' },
      { table: 'proposals_v2', column: 'proposed_by_agent_ids' },
    ]) {
      if (!targetTables.has(jsonSpec.table)) continue;
      const info = await targetClient.execute(`PRAGMA table_info(${quoteIdentifier(jsonSpec.table)})`);
      if (!info.rows.some((row) => String(row.name) === jsonSpec.column)) continue;
      const rows = await targetClient.execute(`SELECT id, ${quoteIdentifier(jsonSpec.column)} AS value FROM ${quoteIdentifier(jsonSpec.table)}`);
      for (const row of rows.rows) {
        if (typeof row.value !== 'string') continue;
        try {
          const value = JSON.parse(row.value);
          if (!Array.isArray(value) || !value.includes(legacyId)) continue;
          const nextValue = JSON.stringify(value.map((item) => item === legacyId ? canonicalId : item));
          const result = await targetClient.execute({
            sql: `UPDATE ${quoteIdentifier(jsonSpec.table)} SET ${quoteIdentifier(jsonSpec.column)} = ? WHERE id = ?`,
            args: [nextValue, row.id as string],
          });
          changed += result.rowsAffected;
        } catch {
          console.warn(`[db:copy] Could not normalize ${jsonSpec.table}.${jsonSpec.column} for row ${String(row.id)}; source JSON retained.`);
        }
      }
    }
  }

  return changed;
}

async function copyCanonicalAgents(
  sourceClient: ReturnType<typeof createClient>,
  targetClient: ReturnType<typeof createClient>,
  existingSource: Set<string>,
  existingTarget: Set<string>,
): Promise<number> {
  if (!existingSource.has('agents_v2') || !existingTarget.has('agents_v2')) return 0;
  const rows = await sourceClient.execute('SELECT * FROM agents_v2');
  const columnsResult = await sourceClient.execute('PRAGMA table_info(`agents_v2`)');
  const sourceColumns = new Set(columnsResult.rows.map((row) => String(row.name)));
  let copied = 0;

  const canonicalFirstRows = [...rows.rows].sort((a, b) => {
    const aId = textValue((a as unknown as LegacyRow).id, '');
    const bId = textValue((b as unknown as LegacyRow).id, '');
    return Number(Object.prototype.hasOwnProperty.call(LEGACY_TO_CANONICAL, aId)) - Number(Object.prototype.hasOwnProperty.call(LEGACY_TO_CANONICAL, bId));
  });
  for (const raw of canonicalFirstRows) {
    const row = raw as unknown as LegacyRow;
    const id = textValue(row.id, '');
    if (!id) continue;
    const canonicalId = LEGACY_TO_CANONICAL[id] ?? id;
    const createdAt = textValue(row.created_at, new Date().toISOString());
    const result = await targetClient.execute({
      sql: `INSERT OR IGNORE INTO agents_v2 (
        id, name, role_title, role_code, persona_prompt, critical_lens,
        model_id, fallback_model_id, zone, status, energy, morale,
        can_mutate_apps, color, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        canonicalId, textValue(row.name, id), textValue(row.role_title, 'موظف'),
        textValue(row.role_code, 'CUSTOM_AGENT'),
        textValue(row.persona_prompt, 'مساعد متخصص يعمل وفق صلاحياته وتعليمات المهمة.'),
        textValue(row.critical_lens, 'رصد المخاطر والفجوات التنفيذية دون تجاوز الصلاحيات.'),
        textValue(row.model_id, 'auto'),
        typeof row.fallback_model_id === 'string' ? row.fallback_model_id : null,
        textValue(row.zone, 'desk'), textValue(row.status, 'idle'),
        numberValue(row.energy, 85), numberValue(row.morale, 85),
        row.can_mutate_apps === 1 || row.can_mutate_apps === true ? 1 : 0,
        sourceColumns.has('color') ? textValue(row.color, '#38bdf8') : '#38bdf8',
        createdAt, textValue(row.updated_at, createdAt),
      ],
    });
    copied += result.rowsAffected;
  }
  return copied;
}

async function copyCanonicalDesks(
  sourceClient: ReturnType<typeof createClient>,
  targetClient: ReturnType<typeof createClient>,
  existingSource: Set<string>,
  existingTarget: Set<string>,
): Promise<number> {
  if (!existingSource.has('desks_v2') || !existingTarget.has('desks_v2')) return 0;
  const rows = await sourceClient.execute('SELECT * FROM desks_v2');
  let copied = 0;

  const canonicalFirstRows = [...rows.rows].sort((a, b) => {
    const aId = textValue((a as unknown as LegacyRow).agent_id, '');
    const bId = textValue((b as unknown as LegacyRow).agent_id, '');
    return Number(Object.prototype.hasOwnProperty.call(LEGACY_TO_CANONICAL, aId)) - Number(Object.prototype.hasOwnProperty.call(LEGACY_TO_CANONICAL, bId));
  });
  for (const raw of canonicalFirstRows) {
    const row = raw as unknown as LegacyRow;
    const id = textValue(row.id, '');
    const sourceAgentId = textValue(row.agent_id, '');
    const agentId = LEGACY_TO_CANONICAL[sourceAgentId] ?? sourceAgentId;
    if (!id || !agentId) continue;

    const agent = await targetClient.execute({ sql: 'SELECT id FROM agents_v2 WHERE id = ? LIMIT 1', args: [agentId] });
    if (!agent.rows.length) {
      console.warn(`[db:copy] Skipping desk ${id}: canonical agent ${agentId} is missing.`);
      continue;
    }
    const existing = await targetClient.execute({ sql: 'SELECT id FROM desks_v2 WHERE agent_id IN (?, ?) LIMIT 1', args: [agentId, sourceAgentId] });
    if (existing.rows.length) continue;

    const position = await allocateDeskPosition(
      targetClient,
      row.x == null ? null : numberValue(row.x, 50),
      row.y == null ? null : numberValue(row.y, 160),
      copied,
    );
    const result = await targetClient.execute({
      sql: 'INSERT OR IGNORE INTO desks_v2 (id, label, agent_id, x, y, is_occupied, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      args: [
        id, textValue(row.label, `DESK-${agentId}`), agentId,
        position.x, position.y,
        row.is_occupied === 0 || row.is_occupied === false ? 0 : 1,
        textValue(row.created_at, new Date().toISOString()),
      ],
    });
    copied += result.rowsAffected;
  }
  return copied;
}

async function copyAgentsAndDesks(
  sourceClient: ReturnType<typeof createClient>,
  targetClient: ReturnType<typeof createClient>,
  existingSource: Set<string>,
  existingTarget: Set<string>,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = { agents_v2: 0, desks_v2: 0 };
  if (!existingSource.has('agents') || !existingTarget.has('agents_v2')) return counts;

  const legacyResult = await sourceClient.execute('SELECT * FROM agents');
  const legacyAgents = (legacyResult.rows as unknown as LegacyRow[]).sort((a, b) => {
    const aId = textValue(a.id, '');
    const bId = textValue(b.id, '');
    return Number(Object.prototype.hasOwnProperty.call(LEGACY_TO_CANONICAL, aId)) - Number(Object.prototype.hasOwnProperty.call(LEGACY_TO_CANONICAL, bId));
  });

  for (let index = 0; index < legacyAgents.length; index += 1) {
    const legacy = legacyAgents[index];
    const id = textValue(legacy.id, '');
    if (!id) continue;
    const canonicalId = LEGACY_TO_CANONICAL[id] ?? id;

    const name = textValue(legacy.name, id);
    const roleTitle = textValue(legacy.role_title ?? legacy.roleTitle ?? legacy.title ?? legacy.role, 'موظف');
    const createdAt = textValue(legacy.created_at ?? legacy.createdAt, new Date().toISOString());
    const updatedAt = textValue(legacy.updated_at ?? legacy.updatedAt, createdAt);
    const roleCode = roleCodeForLegacy(legacy, id, name);
    const insertAgent = await targetClient.execute({
      sql: `INSERT OR IGNORE INTO agents_v2 (
        id, name, role_title, role_code, persona_prompt, critical_lens,
        model_id, fallback_model_id, zone, status, energy, morale,
        can_mutate_apps, color, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        canonicalId,
        name,
        roleTitle,
        roleCode,
        textValue(legacy.persona_prompt ?? legacy.personaPrompt ?? legacy.persona, 'مساعد متخصص يعمل وفق صلاحياته وتعليمات المهمة.'),
        textValue(legacy.critical_lens ?? legacy.criticalLens, 'رصد المخاطر والفجوات التنفيذية دون تجاوز الصلاحيات.'),
        textValue(legacy.model_id ?? legacy.modelId, 'auto'),
        typeof (legacy.fallback_model_id ?? legacy.fallbackModelId) === 'string' ? String(legacy.fallback_model_id ?? legacy.fallbackModelId) : null,
        textValue(legacy.zone, 'desk'),
        textValue(legacy.status, 'idle'),
        numberValue(legacy.energy, 85),
        numberValue(legacy.morale, 85),
        legacy.can_mutate_apps === 1 || legacy.canMutateApps === true ? 1 : 0,
        textValue(legacy.color, '#38bdf8'),
        createdAt,
        updatedAt,
      ],
    });
    counts.agents_v2 += insertAgent.rowsAffected;

    if (existingTarget.has('desks_v2')) {
      const currentDesk = await targetClient.execute({
        sql: 'SELECT id FROM desks_v2 WHERE agent_id IN (?, ?) LIMIT 1',
        args: [canonicalId, id],
      });
      if (currentDesk.rows.length) continue;

      const hasLegacyX = legacy.desk_x != null || legacy.deskX != null;
      const hasLegacyY = legacy.desk_y != null || legacy.deskY != null;
      const fallbackX = 50 + (index % 3) * 70;
      const fallbackY = 160 + Math.floor(index / 3) * 42;
      const preferredX = hasLegacyX ? numberValue(legacy.desk_x ?? legacy.deskX, fallbackX) : null;
      const preferredY = hasLegacyY ? numberValue(legacy.desk_y ?? legacy.deskY, fallbackY) : null;
      const position = await allocateDeskPosition(targetClient, preferredX, preferredY, index);
      const deskId = `legacy-desk-${canonicalId}`;
      const insertDesk = await targetClient.execute({
        sql: `INSERT OR IGNORE INTO desks_v2 (id, label, agent_id, x, y, is_occupied, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [deskId, `DESK-${String(index + 1).padStart(2, '0')}`, canonicalId, position.x, position.y, 1, createdAt],
      });
      counts.desks_v2 += insertDesk.rowsAffected;
      if (!hasLegacyX || !hasLegacyY) {
        console.info(`[db:copy] Agent ${id} had incomplete legacy coordinates; deterministic fallback applied.`);
      }
    }
  }

  return counts;
}

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

async function reconcileCopyKeys(
  sourceClient: ReturnType<typeof createClient>,
  targetClient: ReturnType<typeof createClient>,
  sourceTables: Set<string>,
  targetTables: Set<string>,
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  let missingTotal = 0;

  for (const spec of COPIES) {
    if (!sourceTables.has(spec.source)) continue;
    const keyColumn = spec.targetColumns[0];
    if (!keyColumn) continue;
    const reconciliationPrefix = `reconcile_${spec.source}_to_${spec.target}`;
    const sourceRows = await sourceClient.execute(
      `SELECT ${quoteIdentifier(keyColumn)} AS copy_key FROM ${quoteIdentifier(spec.source)}`,
    );
    const sourceKeys = new Set(sourceRows.rows
      .map((row) => row.copy_key)
      .filter((value): value is string | number => typeof value === 'string' || typeof value === 'number')
      .map(String));

    let targetKeys = new Set<string>();
    if (targetTables.has(spec.target)) {
      const targetRows = await targetClient.execute(
        `SELECT ${quoteIdentifier(keyColumn)} AS copy_key FROM ${quoteIdentifier(spec.target)}`,
      );
      targetKeys = new Set(targetRows.rows
        .map((row) => row.copy_key)
        .filter((value): value is string | number => typeof value === 'string' || typeof value === 'number')
        .map(String));
    }

    const missing = [...sourceKeys].filter((key) => !targetKeys.has(key));
    result[`${reconciliationPrefix}_source_keys`] = sourceKeys.size;
    result[`${reconciliationPrefix}_target_keys`] = targetKeys.size;
    result[`${reconciliationPrefix}_missing_keys`] = missing.length;
    missingTotal += missing.length;
    if (missing.length) {
      console.error(`[db:copy] Missing ${missing.length} source keys in ${spec.target}; sample: ${missing.slice(0, 10).join(', ')}`);
    }
  }

  if (sourceTables.has('agents_v2') || sourceTables.has('agents')) {
    const expectedAgentIds = new Set<string>();
    for (const table of ['agents_v2', 'agents']) {
      if (!sourceTables.has(table)) continue;
      const rows = await sourceClient.execute(`SELECT id FROM ${quoteIdentifier(table)}`);
      for (const row of rows.rows) {
        if (typeof row.id !== 'string') continue;
        expectedAgentIds.add(LEGACY_TO_CANONICAL[row.id] ?? row.id);
      }
    }
    let targetAgentRows: Array<{ id: unknown }> = [];
    if (targetTables.has('agents_v2')) {
      const targetRows = await targetClient.execute('SELECT id FROM agents_v2');
      targetAgentRows = targetRows.rows as unknown as Array<{ id: unknown }>;
    }
    const targetAgentIds = new Set(targetAgentRows
      .map((row) => row.id)
      .filter((value): value is string => typeof value === 'string'));
    const missingAgents = [...expectedAgentIds].filter((id) => !targetAgentIds.has(id));
    result.reconcile_agents_expected = expectedAgentIds.size;
    result.reconcile_agents_missing = missingAgents.length;
    missingTotal += missingAgents.length;
    if (missingAgents.length) {
      console.error(`[db:copy] Missing canonical agent IDs after recovery: ${missingAgents.join(', ')}`);
    }
  }

  result.reconciliation_missing_total = missingTotal;
  return result;
}

export async function copyLegacyData(): Promise<Record<string, number>> {
  const configuredSourcePath = process.env.DATABASE_PATH?.trim();
  const sourcePath = localDatabasePath(configuredSourcePath || './data/office.db');
  const targetUrl = process.env.DATABASE_URL || 'file:./data/office.db';
  const targetPath = targetLocalPath(targetUrl);
  const remoteTarget = targetPath === null;

  if (remoteTarget && process.env.NODE_ENV === 'production' && !configuredSourcePath) {
    throw new Error('DATABASE_PATH must explicitly identify the legacy SQLite source for remote production data recovery.');
  }
  if (!existsSync(sourcePath)) {
    if (configuredSourcePath) {
      throw new Error(`Configured DATABASE_PATH does not exist: ${sourcePath}`);
    }
    console.warn(`[db:copy] Default legacy source database not found at ${sourcePath}; no legacy rows were copied.`);
    return {};
  }

  const sameLocalDatabase = targetPath !== null && resolve(sourcePath) === resolve(targetPath);
  const authToken = process.env.DATABASE_AUTH_TOKEN?.trim();
  const isRemoteTarget = !targetUrl.startsWith('file:') && targetUrl !== ':memory:';
  if (isRemoteTarget && process.env.NODE_ENV === 'production' && !authToken) {
    throw new Error('DATABASE_AUTH_TOKEN is required to copy legacy data into a remote production database.');
  }
  const sourceClient = createClient({ url: pathToFileURL(sourcePath).href });
  const targetClient = sameLocalDatabase ? sourceClient : createClient({ url: targetUrl, ...(authToken ? { authToken } : {}) });

  try {
    const sourceTables = await sourceClient.execute("SELECT name FROM sqlite_master WHERE type='table'");
    const targetTables = await targetClient.execute("SELECT name FROM sqlite_master WHERE type='table'");
    const existingSource = new Set(sourceTables.rows.map((row) => String(row.name)));
    const existingTarget = new Set(targetTables.rows.map((row) => String(row.name)));
    const copied: Record<string, number> = {};

    // Canonical source records take precedence over legacy projections. Copy all
    // parent identities/desks before dependent discussions, messages and events.
    copied.agents_v2 = await copyCanonicalAgents(sourceClient, targetClient, existingSource, existingTarget);
    copied.desks_v2 = await copyCanonicalDesks(sourceClient, targetClient, existingSource, existingTarget);

    const legacyWorkforceCounts = await copyAgentsAndDesks(sourceClient, targetClient, existingSource, existingTarget);
    copied.agents_v2 += legacyWorkforceCounts.agents_v2;
    copied.desks_v2 += legacyWorkforceCounts.desks_v2;

    for (const spec of COPIES) {
      copied[spec.target] = await copyRows(sourceClient, targetClient, existingSource, existingTarget, spec);
    }

    // Preserve both current canonical events and the older activity stream.
    // Agent references are nulled (and retained in payload) only for orphaned
    // historical actors, because activity_events_v2.agent_id is nullable.
    copied.activity_events_v2 = await copyActivityRows(sourceClient, targetClient, 'activity_events_v2', '');
    copied.activity_events_v2 += await copyActivityRows(sourceClient, targetClient, 'agent_activities_v2', 'migrated-');
    copied.canonicalized_agent_references = await canonicalizeAgentReferences(targetClient, existingTarget);
    const reconciliation = await reconcileCopyKeys(sourceClient, targetClient, existingSource, existingTarget);
    Object.assign(copied, reconciliation);
    if (process.env.NODE_ENV === 'production' && reconciliation.reconciliation_missing_total > 0) {
      throw new Error(`Legacy recovery reconciliation failed: ${reconciliation.reconciliation_missing_total} source keys are missing in the canonical target.`);
    }

    const summary = Object.entries(copied).map(([table, count]) => `${table}+${count}`).join(', ');
    console.info(`[db:copy] Source: ${sourcePath}`);
    console.info(`[db:copy] Target: ${targetPath ?? 'remote libSQL database'}`);
    console.info(`[db:copy] Inserted rows: ${summary || 'none'}`);
    return copied;
  } finally {
    if (targetClient !== sourceClient) targetClient.close();
    sourceClient.close();
  }
}
