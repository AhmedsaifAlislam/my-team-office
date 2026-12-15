> **Historical document notice (2026-12-15):** This phase record belongs to the earlier `feature/virtual-office-rebuild-20261208` / PR #40 workstream. It is retained as implementation history, not as the active roadmap or proof of current product acceptance. The authoritative status and remaining gates are in [docs/virtual-office/UNIFIED_ROADMAP.md](../docs/virtual-office/UNIFIED_ROADMAP.md). "Implemented"/"CI passed" below refers only to the scoped historical phase and its stated tests; it does not mean browser/WebGL verified or owner accepted. Do not use this document to report the current office as complete.

---

# Task-Driven Autonomous Movement — Phase 5

**Branch:** `feature/virtual-office-rebuild-20261208`  
**PR:** #40 (Draft)  
**Prerequisite:** Phase 4 passed CI run `48084089570`.  
**Status:** Implemented and validated in CI run `48085016335`.

## 1. Objective

Make office movement respond to actual task assignment and workflow state while preserving manual control. The first autonomous version is deterministic and explainable; it does not ask an LLM to invent movement decisions.

## 2. Policy

| Task state | Destination | Reason |
|---|---|---|
| `ASSIGNED` | `desk` | Start focused work |
| `IN_PROGRESS` | `desk` | Continue focused work |
| `BLOCKED` | `boardroom` | Surface a blocker for collaboration |
| `REVIEW` | `boardroom` | Prepare work for review |
| `INBOX`, `DONE`, `ARCHIVED`, `CANCELLED`, unassigned | No automatic movement | No active work destination |

When an agent has multiple active tasks, choose one deterministically: priority (urgent > high > medium > low), earliest due date, newest update, then stable task ID.

## 3. Manual override and safety

- Never create a task-driven movement while the agent already has an active movement, regardless of source.
- A manual movement takes precedence over task policy until the task is updated after that manual movement was created.
- A later task update can resume task-driven movement if the task's new destination differs from the agent's current zone.
- Never move an agent to `desk` if no canonical desk is assigned.
- Never mutate the agent's canonical zone/status from the policy service. Arrival reconciliation remains the only movement completion writer.
- Persist source `task`, taskId, stable idempotency key, and worker actor identity.
- Use the existing one-active-movement constraint and transactional movement/activity insert.
- Do not add database migrations in this phase.

## 4. Runtime integration

- Reconcile task intents from canonical `tasks_v2` records during the existing durable runtime worker poll.
- Bound task reads and per-poll movement creation.
- Re-check task version, assignee, agent zone, manual override, active movement, and idempotency inside the transaction before inserting.
- Failures must be isolated so movement arrival reconciliation and runtime event processing continue.

## 5. Implementation\n\n- Added a pure deterministic task movement policy and priority/due-date selection.\n- Added transactional task-driven movement creation from the runtime worker poll.\n- The service re-checks task version, assignee, agent state, active movement, latest manual movement, and idempotency inside the transaction.\n- Task-driven movements persist `source=task`, `taskId`, worker actor identity, route waypoints, and ETA.\n- The runtime worker now reconciles arrivals first, then task movement intents, then durable runtime events.\n- Periodic presence ticks cannot overwrite an agent while an active task is assigned.\n- No schema migration was required.\n\n## 6. Validation

- Pure policy tests for status mapping, priority ordering, due-date ordering, no-intent states, and manual override comparison.
- Disposable-SQLite integration tests for task movement creation, deduplication, arrival, manual movement precedence, and policy resumption after a later task update.
- Existing movement API, interpolation, coordinate, TypeScript, and production build checks remain mandatory.

## 7. Deferred

- LLM-selected movement destinations; policy remains rule-based and auditable.
- Multi-agent meetings, shared meeting reservations, collision avoidance, and dynamic path planning.
- Idle-time/cafeteria routines and cosmetic wandering; no movement without a meaningful task trigger.
\n\n**CI result:** `48085016335` passed disposable migrations, movement API/SQLite integration (including task-driven movement, deduplication, arrival, manual override, and resumption), movement policy tests, interpolation tests, WebGL coordinate tests, TypeScript, and production build.\n