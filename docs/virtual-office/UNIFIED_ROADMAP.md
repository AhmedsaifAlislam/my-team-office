# Virtual Office — Unified Delivery Roadmap

This is the single active product roadmap for the virtual-office rebuild. All virtual-office implementation work must target `feature/virtual-office-unified-20261212` and its single integration PR. Do not create stacked feature branches for individual phases.

## Current baseline

The unified branch includes the original 3D/WebGL office foundation, reference-aligned operations UI, movement domain/API/runtime, task-driven movement, movement visualization, renderer hardening, concurrency checks, furniture-aware A* navigation, assigned workstations, and the latest scene/navigation alignment fixes from PR #53.

Passing automated tests does not prove that the actual browser scene is collision-free. The reported visual defects—characters clipping through desks/office geometry and multiple employees stacking at one point—remain release-blocking until browser acceptance confirms the fixes.

## P0 — Verify and eliminate visible spatial defects

1. Use one authoritative coordinate transform shared by Three.js world coordinates, furniture/character geometry, pointer picking, navigation grid, persisted waypoints, and destination anchors.
2. Derive collision volumes from the same scene/furniture definitions used to render meshes; avoid duplicated hand-entered dimensions.
3. Validate the complete character body/capsule, not just its center point. Include shoulder/head clearance, chair footprint, desk overhang, wall thickness, door openings, and pointer-picking accuracy.
4. Validate every A* edge and every smoothed/interpolated animation segment against swept collision geometry. A safe polyline is insufficient if rendering interpolation cuts corners through furniture.
5. Render the exact persisted route without visual shortcuts or secondary coordinate offsets. Reconcile route changes without teleporting.
6. Test all room transitions, furniture boundaries, doorways, and CSS fallback behavior in the actual Next.js browser app.

Acceptance:
- No character body clips through desks, chairs, walls, glass partitions, counters, plants, or other scene objects.
- Invalid drag paths/drops are rejected or snapped to a reachable valid point.
- Server route, route visualization, and rendered character trajectory coincide.

### Latest geometry parity hardening

The workstation desk-top, chair-seat, and chair-back dimensions now live in one shared `WORKSTATION_GEOMETRY` specification. The Three.js renderer consumes that specification for its meshes, and spatial navigation derives the corresponding inflated collision rectangles from the same values. Regression tests assert the desk collider dimensions match the rendered geometry and that both chair components have collision volumes. This prevents future desk/chair dimension edits from silently drifting between rendering and navigation.

This remains automated geometry validation, not a substitute for browser/WebGL visual acceptance. The live application deployment is separate from the GitHub branch/CI publication; GitHub Pages remains a static demo and does not host the Next.js + SQLite backend.

## P0 — Distinct destinations for group drag and crowding

Implementation update: the shared-zone parking allocator now scans the actual room bounds, checks each candidate against furniture/wall colliders and previously allocated character clearance, and returns an explicit no-slot result instead of reusing the same fallback coordinate. Manual and task-driven movement both use these per-agent destinations. The UI now submits one atomic “return team to assigned workstations” request. The server validates every selected agent, resolves each persistent workstation, plans routes against current character positions and already-planned batch routes, then inserts all movement rows and activity events inside one database transaction. Any invalid member, unavailable workstation, blocked route, or uniqueness conflict aborts the entire transaction. CI integration tests cover invalid-member rollback, distinct destinations, successful batch creation, and idempotent replay.

A partial unique index now enforces one active movement per (target zone, destination coordinate) across server instances. Migration `0017_office_active_destination_reservations` preserves movement history and marks older duplicate active claims as failed before creating the index. The team-return control is now atomic for the selected agents returning to their assigned desks. This does not yet implement general multi-select drag to arbitrary zones, and it does not provide persistent corridor/doorway reservations. Remaining: general-purpose batch allocation, reservation expiry/recovery policy, corridor/doorway reservations, yielding/queueing, and browser visual acceptance.

1. Extend the current atomic desk-return batch contract to multi-select drag-to-zone and arbitrary destination rooms.
2. Allocate a distinct valid parking/workstation/meeting slot for every selected agent before dispatch.
3. Reserve destinations atomically and enforce uniqueness in persistent storage; do not rely only on an in-process queue.
4. If there are fewer free slots than agents, reject the entire batch with a clear no-slot response; never overlap, stack, or teleport them.
5. Add release-on-arrival, cancellation, timeout, retry, and stale-reservation recovery.
6. Render occupied and reserved slots distinctly so waiting is understandable.

Acceptance:
- No two agents share a destination slot or overlap while stationary.
- Dragging all employees to the work area assigns each a distinct workstation.
- Concurrent batch requests remain safe across multiple server instances.

## P1 — Workstation lifecycle and believable work behavior

- Stable workstation identity must be linked to employee identity, not array order or incidental database creation order.
- Default work/idle behavior is seated at the assigned workstation facing the monitor.
- Work, waiting, blocked, review, meeting, break, and return-to-work states have explicit transitions and matching animations.
- Only the assigned owner may occupy their chair; all other agents treat it as blocked.
- Missing or duplicate workstation assignments are detected and surfaced, not silently mapped to another desk.

**Implementation status:** persistent workstation identity is now stored in `desks_v2.workstation_slot` by migration `0018_persistent_workstation_slots`. Scene rendering, CSS fallback, manual movement, task movement, and desk listing resolve the same employee-linked slot. Missing or out-of-range assignments fail closed. Legacy desk X/Y values remain untouched; the visual 2x4 workstation layout is currently resolved from the explicit slot.

### Route-visualization safety hardening

Malformed, missing, truncated, or endpoint-mismatched persisted waypoint arrays now hold the character at the command origin. The renderer no longer synthesizes a direct origin-to-destination segment in those cases, because that fallback can cut through walls or furniture. Valid server-authored routes are preserved exactly. Automated regression coverage verifies malformed and disconnected routes fail closed. This is a software safeguard; browser/WebGL acceptance is still required.

### Atomic assigned-desk batch implementation

`POST /api/office/movements/batch` accepts 1–8 agent IDs and a client idempotency key for a return-to-assigned-desks operation. It plans all routes before inserting any rows, includes other agents' current positions and earlier batch routes as hard constraints, and commits movement records plus activity events in one transaction. The UI now calls this endpoint once rather than issuing sequential per-agent commands. Disposable-SQLite integration coverage verifies all-or-nothing validation, distinct destinations, and idempotent replay. This is not yet a general-purpose room-to-room batch API, and corridor/doorway capacity reservations remain separate work.

## P1 — Multi-agent traffic management

- Persistent reservations for corridors, doorways, destinations, and interaction seats.
- Yielding, queueing, staggered departures, deadlock detection, and deterministic conflict resolution.
- Reservations are acquired/released transactionally and safe across multiple application instances.
- Blocked routes lead to waiting/replanning or a clear failure state, never straight-line fallback or teleportation.

## P2 — Manager/employee and team interactions

Use `INTERACTION_ENGINE_ROADMAP.md` as the domain specification. Implement manager check-ins/reviews, team meetings with distinct pre-reserved seats, collaboration, invitation/acceptance, synchronized lifecycle events, contextual animations, and atomic release of participant/seat reservations.

These interactions are future work until persistence, API, UI, reservations, and synchronized animations are implemented and tested.

## Validation gates

1. Unit tests for geometry, path planning, allocation, and state transitions.
2. Disposable-SQLite integration tests for idempotency, concurrency, rollback, and reservation uniqueness.
3. TypeScript validation and production build.
4. Browser/WebGL acceptance against the actual Next.js application—not only the static GitHub Pages demo.
5. Manual review of simultaneous movement, all-agents-to-office, narrow doors, occupied chairs, and blocked destinations.

## Repository workflow

- Keep all virtual-office product work on `feature/virtual-office-unified-20261212`.
- Keep the unified PR Draft until all P0 acceptance gates pass.
- Do not modify `main` or merge without explicit approval.
- Do not run migrations or write to local/production databases during development. Use disposable CI databases only.
- GitHub Pages is a static demo and must never be represented as the backend-connected application.
