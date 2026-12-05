import { createClient } from '@libsql/client';

/**
 * One-time copy of legacy (non-suffixed) tables into the canonical `*_v2`
 * tables. Idempotent: uses `INSERT OR IGNORE`, so it is safe to run on every
 * migration. If a legacy table does not exist (e.g. a fresh database), that
 * table is skipped.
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
    targetColumns: [
      'id', 'title', 'description', 'project', 'assignee_id', 'status', 'priority',
      'due_at', 'created_by', 'evidence', 'next_action', 'created_at', 'updated_at',
    ],
    select: [
      'id', 'title', 'description', 'project', 'assignee_id', 'status', 'priority',
      'due_at', "COALESCE(created_by, 'legacy')", 'evidence', 'next_action',
      'created_at', 'updated_at',
    ],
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
    targetColumns: [
      'id', 'source', 'raw_text', 'attachments', 'structured', 'best_serial_image',
      'status', 'error', 'created_at', 'processed_at',
    ],
    select: [
      'id', 'source', 'raw_text', "COALESCE(attachments, '[]')",
      "COALESCE(structured, '[]')", 'best_serial_image', 'status', 'error',
      'created_at', 'processed_at',
    ],
  },
  {
    target: 'orders_v2',
    source: 'orders',
    targetColumns: [
      'id', 'inbox_id', 'order_ref', 'erp_order_id', 'customer_name', 'phone', 'address',
      'device_type', 'brand', 'model', 'serial', 'serial2', 'production_date',
      'warranty_status', 'complaint', 'technician', 'parts', 'cost', 'status',
      'confidence', 'missing_fields', 'conflicts', 'maintenance_result', 'erp_payload',
      'injection_result', 'raw_text', 'auto_approve', 'created_at', 'updated_at',
    ],
    select: [
      'id', 'inbox_id', 'order_ref', 'erp_order_id', 'customer_name', 'phone', 'address',
      'device_type', 'brand', 'model', 'serial', 'serial2', 'production_date',
      'warranty_status', 'complaint', 'technician', 'parts', 'cost',
      "COALESCE(status, 'draft')", 'COALESCE(confidence, 0)',
      "COALESCE(missing_fields, '[]')", "COALESCE(conflicts, '[]')",
      'maintenance_result', 'erp_payload', 'injection_result', 'raw_text',
      'COALESCE(auto_approve, 0)', 'created_at', 'updated_at',
    ],
  },
  {
    target: 'approvals_v2',
    source: 'approvals',
    targetColumns: [
      'id', 'type', 'order_id', 'agent_id', 'payload', 'risk', 'status',
      'decided_by', 'decided_at', 'note', 'created_at',
    ],
    select: [
      'id', 'type', 'order_id', 'agent_id', "COALESCE(payload, '{}')",
      "COALESCE(risk, 'medium')", "COALESCE(status, 'pending')", 'decided_by',
      'decided_at', 'note', 'created_at',
    ],
  },
  {
    target: 'memories_v2',
    source: 'memories',
    targetColumns: [
      'id', 'agent_id', 'kind', 'content', 'importance', 'embedding', 'order_id',
      'created_at', 'last_accessed_at',
    ],
    select: [
      'id', 'agent_id', 'kind', 'content', 'COALESCE(importance, 5)', 'embedding',
      'order_id', 'created_at', 'last_accessed_at',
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
    targetColumns: [
      'id', 'agent_id', 'model', 'prompt_tokens', 'completion_tokens', 'cost_usd', 'created_at',
    ],
    select: [
      'id', 'agent_id', "COALESCE(model, 'unknown')", 'COALESCE(prompt_tokens, 0)',
      'COALESCE(completion_tokens, 0)', 'COALESCE(cost_usd, 0)', 'created_at',
    ],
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
    targetColumns: [
      'id', 'type', 'status', 'payload', 'result', 'error', 'created_at', 'updated_at',
    ],
    select: [
      'id', 'type', "COALESCE(status, 'pending')", "COALESCE(payload, '{}')",
      'result', 'error', 'created_at', 'updated_at',
    ],
  },
  {
    target: 'activity_events_v2',
    source: 'agent_activities_v2',
    targetColumns: [
      'id', 'agent_id', 'event_type', 'zone', 'kind', 'summary', 'risk_level', 'created_at',
    ],
    select: [
      'id', 'agent_id', "COALESCE(kind, 'legacy_activity')", 'zone', 'kind',
      'summary', "COALESCE(risk_level, 'low')", 'created_at',
    ],
  },
];

export async function copyLegacyData(): Promise<Record<string, number>> {
  const client = createClient({
    url: process.env.DATABASE_URL || 'file:./data/office.db',
  });
  const copied: Record<string, number> = {};
  try {
    const existing = new Set(
      (await client.execute("SELECT name FROM sqlite_master WHERE type='table'")).rows.map(
        (row) => String(row.name),
      ),
    );

    for (const spec of COPIES) {
      if (!existing.has(spec.source) || !existing.has(spec.target)) continue;
      const before = await client.execute(`SELECT COUNT(*) AS c FROM \`${spec.target}\``);
      await client.execute(
        `INSERT OR IGNORE INTO \`${spec.target}\` (${spec.targetColumns
          .map((c) => `\`${c}\``)
          .join(', ')}) SELECT ${spec.select.join(', ')} FROM \`${spec.source}\``,
      );
      const after = await client.execute(`SELECT COUNT(*) AS c FROM \`${spec.target}\``);
      copied[spec.target] = Number(after.rows[0]?.c ?? 0) - Number(before.rows[0]?.c ?? 0);
    }
    // Migrate the legacy workforce before desks because desks_v2 references agents_v2.
    if (existing.has('agents') && existing.has('agents_v2')) {
      const before = await client.execute("SELECT COUNT(*) AS c FROM agents_v2");
      await client.execute(`
        INSERT OR IGNORE INTO agents_v2 (
          id, name, role_title, role_code, persona_prompt, critical_lens,
          model_id, fallback_model_id, zone, status, energy, morale,
          can_mutate_apps, color, created_at, updated_at
        )
        SELECT
          id,
          name,
          COALESCE(NULLIF(title, ''), role),
          role,
          persona,
          'رصد المخاطر والفجوات التنفيذية وتقديم توصيات عملية قابلة للتحقق.',
          'auto',
          NULL,
          'desk',
          COALESCE(status, 'idle'),
          85,
          85,
          0,
          COALESCE(NULLIF(color, ''), '#38bdf8'),
          created_at,
          created_at
        FROM agents
      `);
      const after = await client.execute("SELECT COUNT(*) AS c FROM agents_v2");
      copied.agents_v2 = Number(after.rows[0]?.c ?? 0) - Number(before.rows[0]?.c ?? 0);
    }

    // Legacy desk coordinates lived on agents.desk_x / agents.desk_y; there was
    // no standalone legacy desks table. Keep the original coordinates and use
    // deterministic IDs so repeated migration runs remain idempotent.
    if (existing.has('agents') && existing.has('agents_v2') && existing.has('desks_v2')) {
      const before = await client.execute("SELECT COUNT(*) AS c FROM desks_v2");
      await client.execute(`
        INSERT OR IGNORE INTO desks_v2 (
          id, label, agent_id, x, y, is_occupied, created_at
        )
        SELECT
          'legacy-desk-' || a.id,
          'DESK-' || a.id,
          a.id,
          COALESCE(a.desk_x, 0),
          COALESCE(a.desk_y, 0),
          1,
          a.created_at
        FROM agents a
        INNER JOIN agents_v2 a2 ON a2.id = a.id
      `);
      const after = await client.execute("SELECT COUNT(*) AS c FROM desks_v2");
      copied.desks_v2 = Number(after.rows[0]?.c ?? 0) - Number(before.rows[0]?.c ?? 0);
    }
  } finally {
    client.close();
  }
  return copied;
}
