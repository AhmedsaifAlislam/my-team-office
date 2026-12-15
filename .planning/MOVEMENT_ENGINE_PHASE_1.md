> **Historical document notice (2026-12-15):** This phase record belongs to the earlier `feature/virtual-office-rebuild-20261208` / PR #40 workstream. It is retained as implementation history, not as the active roadmap or proof of current product acceptance. The authoritative status and remaining gates are in [docs/virtual-office/UNIFIED_ROADMAP.md](../docs/virtual-office/UNIFIED_ROADMAP.md). "Implemented"/"CI passed" below refers only to the scoped historical phase and its stated tests; it does not mean browser/WebGL verified or owner accepted. Do not use this document to report the current office as complete.

---

# Movement Domain — Phase 1 Analysis & Plan

**Branch:** `feature/virtual-office-rebuild-20261208`  
**Parent PR:** #40  
**Status:** Implemented; movement domain CI passed on PR #40. UI/worker integration is tracked separately in Phase 2  
**Boundary:** Never modify `main`; never run migrations against local or production databases during this phase.

## 1. Findings

- The current `PATCH /api/zones` endpoint directly mutates agent zone/status and desk occupancy. It has no durable movement command, lifecycle, replay protection, or movement history.
- Canonical sources already exist: `agents_v2`, `desks_v2`, `tasks_v2`, `activity_events_v2`, and `runtime_events_v2`.
- Authorization uses fresh role permissions plus explicit `agents.manage` capability checks. Manual movement must retain both gates.
- Task status values are not a single enum in the current schema; automation must use an explicit allowlist and must not infer completion or create fake work.
- SQLite/LibSQL transactions and Drizzle migrations are the established persistence path. The migration journal currently ends at `0015_approval_expiry`.

## 2. Phase 1 scope

Deliver a durable manual movement domain before adding autonomous behavior or the WebGL renderer.

### Persistence

Add an additive migration and Drizzle schema for `office_movements_v2` with:
- canonical movement ID and canonical agent foreign key;
- movement source (`manual`, `task`, `meeting`, `system`);
- source/target zone and normalized origin/destination coordinates;
- server-generated waypoint JSON and estimated duration;
- lifecycle status (`queued`, `moving`, `arrived`, `cancelled`, `failed`);
- requester/actor, optional task reference, correlation ID;
- unique idempotency key;
- created/started/estimated-arrival/arrived/cancelled timestamps and structured failure code.

Add indexes for agent lifecycle history and active movement lookup. Do not duplicate agents, tasks, desks, or activity data.

## 3. Domain invariants

1. The server owns position, route, ETA, status transitions, and arrival confirmation. Browser input may request a destination only.
2. One active movement per agent. Concurrent commands must be serialized/guarded transactionally.
3. Replaying the same idempotency key returns the original command and never creates a second movement.
4. A new command cannot silently replace an active command; cancellation/replacement is an explicit audited operation.
5. Only valid lifecycle transitions are accepted. Terminal states cannot be reopened.
6. Every accepted command and lifecycle transition writes a durable activity event in the same transaction.
7. Manual movement requires fresh `CAN_MANAGE_AGENTS` permission and `agents.manage` capability. The actor is derived from the authenticated session, never from request JSON.
8. The owner avatar remains excluded from staff simulation.
9. A failed validation must leave agent, desk, movement, and event state unchanged.
10. No random movement, fake task completion, or browser-trusted arrival.

## 4. API contract

- `POST /api/office/movements`: create or replay a manual movement command. Input is limited to `agentId`, `targetZone`, and `idempotencyKey`; coordinates and waypoints are server-derived.
- `GET /api/office/movements?agentId=...`: read durable movement history/current state, guarded by `CAN_READ_STATE`.
- Existing `PATCH /api/zones` remains temporarily compatible but must be treated as a legacy direct-mutation path. It will be deprecated only after the UI is migrated to the command API and compatibility is tested.
- A trusted server-side processor will advance `queued` to `moving` and `moving` to `arrived` based on persisted timestamps. No public endpoint may accept a client assertion that a movement has arrived.

## 5. Execution sequence

1. Add schema + additive SQL migration + migration journal entry.
2. Implement pure zone geometry/path planning and lifecycle transition helpers.
3. Implement transactional command creation, idempotency, active-command guard, actor attribution, and event append.
4. Implement authenticated API routes and read projection.
5. Add focused tests for idempotency, invalid zones, concurrent active commands, lifecycle transition rules, authorization, and rollback behavior.
6. Update the office snapshot to expose movement state without fabricating positions.
7. Run CI disposable migrations, focused planner/lifecycle tests, typecheck, and production build; inspect changed files and PR diff. The current CI suite does not yet include full API/database integration tests; those remain an explicit follow-up.

## 6. Explicitly deferred

- Autonomous task-driven movement and task assignment policy.
- Room/meeting reservations and multi-agent collision avoidance.
- SSE/WebSocket transport and reconnect protocol.
- Three.js/WebGL renderer, character rigging, animation blending, camera controls.
- Meetings, conversations, and agent-to-agent interaction sessions.

These are separate phases and will not be claimed complete by Phase 1.

## 7. Acceptance criteria

- Same idempotency key returns the same movement ID.
- Concurrent active movement requests for one agent cannot both be accepted.
- Invalid destination or malformed payload creates no database writes.
- Only authenticated, authorized actors can request manual movement.
- Movement state survives refresh/restart and is visible from the read API.
- CI currently validates planner/lifecycle behavior, migration, typecheck, and build; it does not yet prove every API authorization/concurrency/rollback criterion.
- Lifecycle transitions are server-owned and terminal states remain terminal.
- Every accepted transition is auditable and correlated.
- Disposable migration rehearsal, typecheck, production build, and focused tests pass.
