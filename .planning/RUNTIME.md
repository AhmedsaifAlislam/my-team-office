# Runtime Queue Operations

## Architecture

- All runtime work is persisted in `agent_jobs_v2`; in-memory events are not authoritative.
- `autonomousEventBus.emit()` enqueues an idempotent `event_handler` job.
- The worker claims one job at a time using a conditional database update and a database-wide lease in `runtime_locks_v2`.
- Job and runtime leases are renewed while a job is executing. Writes require the current worker ID and a live job lease.
- Task execution jobs are tied to both `taskId` and `assignmentVersion`; stale assignments are cancelled before they can hand off results.
- Failed jobs use bounded exponential retry and move to `dead` after `maxAttempts`.
- Task execution failures move the still-current task to `BLOCKED`; a manager must review and reopen/reassign it.

## Job states

| State | Meaning |
|---|---|
| `queued` | Ready when `availableAt` is reached |
| `running` | Claimed by one worker with a lease |
| `retry` | Failed transiently; waits until `availableAt` |
| `completed` | Handler completed successfully |
| `dead` | Retry budget exhausted |
| `cancelled` | Cancelled or stale |

## Hosting modes

### Persistent Node process

Next.js Node instrumentation starts the process-local queue pump automatically in production. In development, set `ENABLE_AUTONOMOUS=true` to enable it.

### Serverless / request-driven hosting

Serverless platforms may freeze or terminate process-local timers. Configure an authenticated external scheduler to POST to:

`POST /api/runtime/worker`

Use a service identity with `CAN_TRIGGER_AUTONOMOUS`. The endpoint runs one queue-pump attempt; the database lease prevents overlap with other instances. Schedule it at a cadence appropriate to the host's request-duration limits. The worker endpoint does not claim that a job was processed if the instance did not acquire the lease.

## Operations endpoints

- `GET /api/runtime/jobs`: queue list and aggregate status counts for workforce managers; agents can see only jobs assigned to themselves.
- `GET /api/runtime/jobs/:id`: scoped job details.
- `POST /api/runtime/jobs/:id`: retry a dead/cancelled non-task job. Task jobs must be retried through task status/assignment changes.
- `DELETE /api/runtime/jobs/:id`: cancel queued/retry non-task jobs. Running jobs cannot be force-cancelled through this endpoint.
- `POST /api/agents/tick`: enqueue the next idempotent autonomous tick; it does not execute the agents synchronously.

## Migration and release gates

1. Back up the target database and verify the source/target URLs.
2. Apply migrations `0009_agent_jobs_runtime_locks.sql` and `0010_task_assignment_version.sql` in order.
3. Verify schema, foreign keys, indexes, and queue reads against a disposable copy before enabling the worker.
4. Enable the worker only after the permission matrix and stale-assignment tests pass.
5. Monitor `queued`, `retry`, `dead`, expired leases, and task transitions to `BLOCKED`.

No production migration or live job execution is performed by this documentation change.


## Operational safety notes

- Task execution creates a reviewable draft in the task evidence field and moves the task to `REVIEW`; it does not perform external actions or submit ERP changes.
- Task jobs are fenced by `assignment_version`. Reassignment or reopening an executable task increments the version so stale jobs cannot commit.
- Background execution is disabled unless `ENABLE_AUTONOMOUS=true` is explicitly configured. Enqueued jobs remain durable while the worker is disabled.
- The request-driven worker endpoint requires an authenticated account with `CAN_TRIGGER_AUTONOMOUS`; do not expose it publicly or bypass session authorization.
- Before enabling production execution, set a bounded LLM provider budget, configure alerting for `dead` jobs, and validate queue recovery on a disposable database backup.
