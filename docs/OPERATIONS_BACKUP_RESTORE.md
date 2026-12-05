# Operations: backups, restore, metrics, and alerts

## Database backups

The owner-only endpoint `POST /api/system/backup` creates a local SQLite snapshot using `VACUUM INTO`, verifies that the generated database can be opened, restricts file permissions where supported, and retains the newest 10 snapshots under `data/backups`. `GET /api/system/backup` lists snapshot names, sizes, and timestamps without disclosing absolute server paths.

This endpoint intentionally supports only local `file:` databases. Remote libSQL/Turso databases must use the provider's managed snapshot/export mechanism; the application does not pretend that a local filesystem copy is a remote backup.

### Restore procedure (operator-run, destructive)
1. Stop all application instances and background workers so the database is not being written.
2. Copy the current database file to a separate rollback location.
3. Select the intended snapshot from the owner-only backup list and verify its file size and timestamp.
4. Restore the snapshot to a temporary database path first; open it and verify required tables and recent records.
5. Only after that inspection, replace the configured local database file while the application remains stopped.
6. Start one application instance, run migrations, and check `/api/health`, owner login, recent tasks, approvals, messages, audit-chain verification, and Bridge queue state.
7. Keep the pre-restore database copy until the owner confirms the restored state.

Never accept a restore path from a request body and do not expose a public restore endpoint. A restore must be an explicit operator action with a verified snapshot.

## Request and operation metrics

Migration `0014_request_metrics` stores method, normalized route, status, handler duration, correlation ID, and timestamp. It stores no request bodies, headers, tokens, or user content. The wrapper instruments selected API routes and adds a `Server-Timing` header. Memory retrieval is recorded as the fixed internal operation `internal/memory_retrieval`.

Metrics are retained for 30 days; best-effort pruning runs no more than once every six hours per application instance. In serverless or multi-instance deployments, use a deployment-level scheduled retention job as the authoritative cleanup mechanism.

### Initial alert thresholds
- Critical: any runtime dead-letter event.
- Warning: any failed Bridge job.
- Warning: monitored route P95 above 2,000 ms when at least 10 samples exist.
- Critical: monitored route 5xx rate above 5% when at least 20 samples exist.

These are visible dashboard alerts, not external notifications. Email/Slack/webhook delivery and deployment-specific paging are not implemented.

## Measurement coverage and limitations
- Chat route duration includes the model round trip.
- Memory retrieval has a separate internal duration measurement.
- Only explicitly wrapped routes contribute API latency samples; do not interpret missing samples as zero latency.
- Browser rendering/Core Web Vitals and full API coverage remain unmeasured.
- The analytics dashboard uses the newest 2,000 request samples in its 24-hour window; high-volume deployments should move aggregation to SQL or a dedicated metrics store.

## Deployment notes
- Keep the local backup endpoint disabled or unavailable on serverless deployments without persistent local storage.
- Configure provider-managed backups for remote databases.
- Monitor backup age and perform restore drills; a successful snapshot creation alone does not prove recoverability.
- Do not include database contents or secrets in logs or exported metrics.
