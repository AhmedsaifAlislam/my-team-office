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
  select: string[];
};

const COPIES: CopySpec[] = [
  {
    target: 'tasks_v2',
    source: 'tasks',
    targetColumns: ['id', 'title', 'description', 'project', 'assignee_id', 'status', 'priority', 'due_at', 'created_by', 'evidence', 'next_action', 'created_at', 'updated_at'],
    select: ['id', 'title', 'description', 'project', 'assignee_id', 'status', 'priority', 'due_at', "COALESCE(created_by, 'legacy')", 'evidence', 'next_action', 'created_at', 'updated_at'],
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
    targetColumns: ['id', 'channel_id', 'sender_type', 'sender_id', 'content', 'meta', 'created_at'],
    select: ['id', 'channel_id', 'sender_type', 'sender_id', 'content', 'meta', 'created_at'],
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
    targetColumns: ['id', 'agent_id', 'kind', 'content', 'importance', 'embedding', 'order_id', 'created_at', 'last_accessed_at'],
    select: ['id', 'agent_id', 'kind', 'content', 'COALESCE(importance, 5)', 'embedding', 'order_id', 'created_at', 'last_accessed_at'],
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
  {
    target: 'activity_events_v2',
    source: 'agent_activities_v2',
    targetColumns: ['id', 'agent_id', 'event_type', 'zone', 'kind', 'summary', 'payload_json', 'risk_level', 'created_at'],
    select: ["'migrated-' || id", 'agent_id', "COALESCE(kind, 'legacy_activity')", 'zone', 'kind', 'summary', "json_object('riskLevel', risk_level)", "COALESCE(risk_level, 'low')", 'created_at'],
  },
];

type LegacyRow = Record<string, unknown>;

function localDatabasePath(value: string): string {
  if (value.startsWith('file://')) return fileURLToPath(new URL(value));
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

async function copyRows(
  sourceClient: ReturnType<typeof createClient>,
  targetClient: ReturnType<typeof createClient>,
  existingSource: Set<string>,
  existingTarget: Set<string>,
  spec: CopySpec,
): Promise<number> {
  if (!existingSource.has(spec.source) || !existingTarget.has(spec.target)) return 0;

  const selected = spec.select.map((expression, index) => `${expression} AS "c${index}"`).join(', ');
  const rows = await sourceClient.execute(`SELECT ${selected} FROM \`${spec.source}\``);
  if (!rows.rows.length) return 0;

  const columns = spec.targetColumns.map((column) => `\`${column}\``).join(', ');
  const placeholders = spec.targetColumns.map(() => '?').join(', ');
  const insertSql = `INSERT OR IGNORE INTO \`${spec.target}\` (${columns}) VALUES (${placeholders})`;
  let copied = 0;

  for (const row of rows.rows) {
    const args = spec.targetColumns.map((_, index) => (row as Record<string, unknown>)[`c${index}`] as never);
    const result = await targetClient.execute({ sql: insertSql, args });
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
  const legacyAgents = legacyResult.rows as unknown as LegacyRow[];

  for (let index = 0; index < legacyAgents.length; index += 1) {
    const legacy = legacyAgents[index];
    const id = textValue(legacy.id, '');
    if (!id) continue;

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
        id,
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
        sql: 'SELECT id FROM desks_v2 WHERE agent_id = ? LIMIT 1',
        args: [id],
      });
      if (currentDesk.rows.length) continue;

      const hasLegacyX = legacy.desk_x != null || legacy.deskX != null;
      const hasLegacyY = legacy.desk_y != null || legacy.deskY != null;
      const fallbackX = 180 + (index % 4) * 130;
      const fallbackY = 210 + Math.floor(index / 4) * 100;
      const x = numberValue(legacy.desk_x ?? legacy.deskX, fallbackX);
      const y = numberValue(legacy.desk_y ?? legacy.deskY, fallbackY);
      const deskId = `legacy-desk-${id}`;
      const insertDesk = await targetClient.execute({
        sql: `INSERT OR IGNORE INTO desks_v2 (id, label, agent_id, x, y, is_occupied, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [deskId, `DESK-${String(index + 1).padStart(2, '0')}`, id, x, y, 1, createdAt],
      });
      counts.desks_v2 += insertDesk.rowsAffected;
      if (!hasLegacyX || !hasLegacyY) {
        console.info(`[db:copy] Agent ${id} had incomplete legacy coordinates; deterministic fallback applied.`);
      }
    }
  }

  return counts;
}

export async function copyLegacyData(): Promise<Record<string, number>> {
  const sourcePath = localDatabasePath(process.env.DATABASE_PATH || './data/office.db');
  const targetUrl = process.env.DATABASE_URL || 'file:./data/office.db';
  const targetPath = targetLocalPath(targetUrl);

  if (!existsSync(sourcePath)) {
    console.warn(`[db:copy] Legacy source database not found at ${sourcePath}; no legacy rows were copied.`);
    return {};
  }

  const sameLocalDatabase = targetPath !== null && resolve(sourcePath) === resolve(targetPath);
  const sourceClient = createClient({ url: pathToFileURL(sourcePath).href });
  const targetClient = sameLocalDatabase ? sourceClient : createClient({ url: targetUrl });

  try {
    const sourceTables = await sourceClient.execute("SELECT name FROM sqlite_master WHERE type='table'");
    const targetTables = await targetClient.execute("SELECT name FROM sqlite_master WHERE type='table'");
    const existingSource = new Set(sourceTables.rows.map((row) => String(row.name)));
    const existingTarget = new Set(targetTables.rows.map((row) => String(row.name)));
    const copied: Record<string, number> = {};

    // Copy agents before dependent activity rows; activity_events_v2.agent_id
    // references agents_v2 and must never be populated ahead of its parent rows.
    const workforceCounts = await copyAgentsAndDesks(sourceClient, targetClient, existingSource, existingTarget);
    Object.assign(copied, workforceCounts);

    for (const spec of COPIES) {
      copied[spec.target] = await copyRows(sourceClient, targetClient, existingSource, existingTarget, spec);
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
