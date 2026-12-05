CREATE TABLE IF NOT EXISTS request_metrics_v2 (
  id TEXT PRIMARY KEY NOT NULL,
  method TEXT NOT NULL,
  route TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  correlation_id TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_request_metrics_route_time
  ON request_metrics_v2(route, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_request_metrics_status_time
  ON request_metrics_v2(status_code, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_request_metrics_created_at
  ON request_metrics_v2(created_at);
