CREATE TABLE IF NOT EXISTS capability_grants_v2 (
  id TEXT PRIMARY KEY NOT NULL,
  agent_id TEXT NOT NULL REFERENCES agents_v2(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES tasks_v2(id) ON DELETE CASCADE,
  capability TEXT NOT NULL,
  resource TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_capability_agent_capability
  ON capability_grants_v2(agent_id, capability, status);
CREATE INDEX IF NOT EXISTS idx_capability_resource
  ON capability_grants_v2(capability, resource);
CREATE INDEX IF NOT EXISTS idx_capability_expiry
  ON capability_grants_v2(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_capability_task
  ON capability_grants_v2(task_id);
