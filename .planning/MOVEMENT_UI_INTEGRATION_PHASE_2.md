> **Historical document notice (2026-12-15):** This phase record belongs to the earlier `feature/virtual-office-rebuild-20261208` / PR #40 workstream. It is retained as implementation history, not as the active roadmap or proof of current product acceptance. The authoritative status and remaining gates are in [docs/virtual-office/UNIFIED_ROADMAP.md](../docs/virtual-office/UNIFIED_ROADMAP.md). "Implemented"/"CI passed" below refers only to the scoped historical phase and its stated tests; it does not mean browser/WebGL verified or owner accepted. Do not use this document to report the current office as complete.

---

# Movement UI Integration & Reconciler — Phase 2

**Branch:** `feature/virtual-office-rebuild-20261208`  
**PR:** #40 (Draft)  
**Status:** Implemented on the branch; CI run #48077975565 passed. Browser and API/database integration acceptance remain open  
**Boundary:** Do not modify `main`. Do not run migrations against local or production databases.

## 1. Review findings

- PR #40 CI run `48069207177` passed all steps: disposable SQLite migrations, movement tests, TypeScript validation, and production build.
- The office UI still calls legacy `PATCH /api/zones`; it does not use the durable `POST /api/office/movements` command API.
- `POST /api/office/movements/advance` exists and is protected by fresh management permission plus `agents.manage`, but nothing invokes it periodically.
- The repository already has a worker entry point: `POST /api/runtime/worker`. It supports an authenticated external worker token and calls `runRuntimeQueueOnce()`. The autonomous worker also has an internal queue poller when `RUNTIME_WORKER_MODE` is not `external`.
- The old `PATCH /api/zones` endpoint directly mutates agent zone/status and desk occupancy. It must not remain the path used by the new office UI.

## 2. Goals

1. Make manual movement from the office UI create a durable movement command.
2. Generate a fresh idempotency key per user action and handle replay/conflict responses.
3. Make due-arrival reconciliation run through the existing trusted worker lifecycle, not a browser timer or an unauthenticated/public trigger.
4. Keep the dedicated advance route protected and make it call the same shared server-side service.
5. Refresh the office scene after a command and after the reconciler changes canonical state.
6. Keep the legacy zones route untouched for compatibility in this slice; remove/deprecate it only after references and compatibility are audited.

## 3. Implementation sequence

1. Extract the reconciler transaction into a server-only domain service under `src/lib/office`.
2. Change `POST /api/office/movements/advance` to retain its existing permission/capability checks and call that service.
3. Invoke the same service from the existing runtime queue processing cycle, so internal worker mode and the authenticated external worker endpoint both advance due movements.
4. Update `src/app/page.tsx` to call `POST /api/office/movements` with `agentId`, `targetZone`, and a cryptographically random idempotency key; do not send client coordinates or status.
5. Surface useful API conflicts/errors and refresh the scene after a successful command.
6. Add tests for idempotency-key generation/validation and reconciler transition/occupancy behavior where the current test harness permits; otherwise add an isolated disposable-DB integration test.
7. Update the phase-1 planning status and this phase's execution notes after implementation.

## 4. Safety invariants

- The server remains the sole authority for route, ETA, arrival, agent status, and desk occupancy.
- Browser code never calls the legacy `PATCH /api/zones` for movement.
- The browser cannot claim arrival or set coordinates/status.
- Reconciliation is idempotent and uses conditional status updates inside a transaction.
- The runtime worker token remains timing-safe and is never exposed to the browser.
- Manual movement keeps both `CAN_MANAGE_AGENTS` and `agents.manage` checks.
- No random movement, inferred task completion, or task-driven autonomy is introduced in this phase.

## 5. Acceptance criteria

- A manual move from the office UI creates exactly one durable movement record.
- Repeating the same idempotency key returns the original movement; conflicting reuse is rejected.
- A movement is not marked arrived before its persisted ETA.
- Due movements are reconciled by the internal worker cycle or authenticated external runtime worker.
- Arrival updates movement, canonical agent zone/status, assigned desk occupancy, and activity event atomically.
- Unauthorized requests cannot create/cancel/reconcile movements.
- Disposable migration rehearsal, focused tests, typecheck, production build, and PR checks pass.
- PR #40 remains Draft; no merge and no change to `main`.

## 6. Implementation record

- Extracted the transactional arrival logic into `src/lib/office/movement-reconciler.ts`.
- The protected advance route now delegates to the shared service.
- The existing runtime queue cycle invokes the reconciler; this works with the internal worker poller and the authenticated external `POST /api/runtime/worker` path.
- The office page now posts movement commands with a cryptographically random idempotency key instead of mutating `/api/zones`.
- Periodic autonomous presence updates use a SQL `NOT EXISTS` guard so they cannot overwrite an active queued/moving command.
- Malformed non-object JSON bodies are rejected with HTTP 400.
- CI run `48077975565` passed the initial API integration suite, TypeScript validation, and production build.
- CI run `48079866769` passed the expanded suite including unauthorized principal rejection and forced transaction rollback verification; migrations, planner/lifecycle tests, API/SQLite integration tests, TypeScript, and production build all passed.

## 7. Remaining validation gaps

- Route-level integration coverage now proves unauthenticated and unauthorized rejection, payload validation, idempotency replay/conflicting reuse, active-movement conflict, history reads, ETA gating, transaction rollback, canonical arrival updates, single-arrival idempotency, and cancellation. A true concurrent multi-request stress test remains open.
- No browser test yet proves that the UI creates a command and that the runtime worker moves canonical state after ETA.
- Characters are not yet interpolated along persisted waypoints; current UI wiring creates the durable command but the in-transit visual is still pending.
- No task-driven autonomous movement is implemented.

## 8. Explicitly deferred

- Task-driven autonomous movement policy and agent decision-making.
- Collision-aware pathfinding and spatial reservations.
- Meetings and interaction sessions.
- SSE/reconnect protocol.
- Three.js/WebGL renderer, rigged characters, animation state machine, and performance/browser acceptance.
