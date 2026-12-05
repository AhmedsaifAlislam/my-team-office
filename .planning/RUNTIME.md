# Durable Runtime Operations

This document describes the durable event queue introduced by migration `0010_durable_runtime_events` and versioned task execution introduced by migration `0011_task_assignment_version`.

## Deployment modes

Choose one mode based on the actual hosting topology. Do not enable internal timers on a serverless deployment.

### Long-lived Node.js process

Set:

```env
RUNTIME_SCHEDULER_MODE=internal
RUNTIME_WORKER_MODE=internal
RUNTIME_WORKER_TOKEN=<random secret of at least 32 characters>
```

- The internal scheduler enqueues one `schedule_tick` event every four minutes.
- The internal queue worker polls every three seconds and claims at most five events per batch.
- Process shutdown stops the scheduler and queue timer and unsubscribes handlers.

### Serverless or externally scheduled deployment

Set:

```env
RUNTIME_SCHEDULER_MODE=external
RUNTIME_WORKER_MODE=external
RUNTIME_WORKER_TOKEN=<random secret of at least 32 characters>
```

Configure platform schedules to call:

- `POST /api/agents/tick` on the desired business cadence (four minutes by default).
- `POST /api/runtime/worker` frequently enough to drain the queue (for example every 5–15 seconds).

Send the secret in the `x-runtime-worker-token` header. Keep it in the hosting provider's secret store; never expose it to browser code or commit a real value.

Both endpoints also accept an authenticated session with `CAN_TRIGGER_AUTONOMOUS`. The runtime token is compared with a timing-safe byte comparison.

## Queue behavior

- Source-of-truth table: `runtime_events_v2`.
- States: `pending`, `processing`, `completed`, `dead`.
- Batch size: maximum five events.
- Lease: 120 seconds, renewed every 30 seconds while a handler is running.
- Attempts: at most five claims before dead-lettering.
- Retry delay: exponential backoff starting at 30 seconds, capped at 15 minutes.
- Expired processing leases can be reclaimed by another worker.
- Handler activity IDs are deterministic from the event ID where possible; consumers must remain idempotent because delivery is at-least-once, not exactly-once.

Business mutations that currently produce task, proposal, approval, inbox, or ERP result events write the event row in the same database transaction as the business change. This prevents a process crash between those writes from losing the corresponding event.

There is not yet a generic cursor-based reconciler for every historical business table. New event producers must use the transactional outbox pattern; do not add a post-commit best-effort event emission for a business mutation.

## Inspection and retry

- `GET /api/runtime/events`: owner/system queue counts and the latest 100 events.
- `POST /api/runtime/events/:id/retry`: owner/system only; retries only events in `dead` state and writes an audit record.
- A missing handler is treated as a processing failure and retried/dead-lettered rather than silently marking the event completed.

## Migration and release gate

Migrations `0010_durable_runtime_events.sql` and `0011_task_assignment_version.sql` are additive. Before applying them to a remote or production database:

1. Take and verify a provider-side backup.
2. Confirm `DATABASE_URL` points to the intended target and `DATABASE_PATH` to the read-only legacy source, if a legacy copy is needed.
3. Confirm the migration journal ordering and timestamp semantics; do not reorder or retimestamp migrations by guesswork.
4. Apply first to a disposable copy and reconcile row counts, indexes, and unique dedupe behavior.
5. Keep a rollback plan. Do not drop legacy tables as part of this stage.

## Operational limits

- The queue provides at-least-once delivery. External side effects require their own idempotency keys.
- Long-running handlers must remain below the hosting platform's request/runtime timeout, or use a persistent Node worker.
- The worker currently claims five events concurrently. Increase only after load and DB lock behavior are measured.
- Queue inspection and dead-letter retry are owner/system operations; do not expose payloads to ordinary agent sessions.
