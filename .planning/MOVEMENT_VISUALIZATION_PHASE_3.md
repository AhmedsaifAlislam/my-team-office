# Movement Visualization — Phase 3

**Branch:** `feature/virtual-office-rebuild-20261208`  
**PR:** #40 (Draft)  
**Status:** Planned after Phase 2 API/SQLite integration CI passed  
**Boundary:** This is an interim renderer integration. Do not represent CSS perspective as WebGL/Three.js.

## 1. Current state

- Movement commands and persisted waypoints are available from the movement domain.
- The office scene endpoint currently returns agents, desks, and activity events, but not active movement records.
- The UI renders each agent at a zone-derived static position. The current `moving` class is only a bob/walk animation; it does not follow the server's waypoints.
- The page polls the scene snapshot every 10 seconds.
- Phase 2 API/SQLite integration, transaction rollback, authorization checks, typecheck, and production build passed in CI run `48079866769`.

## 2. Goals

1. Include active movement records in the canonical scene snapshot, with only fields needed for rendering.
2. Interpolate each moving agent along the persisted server-authored waypoints using `startedAt` and `durationMs`.
3. Map normalized 0..1000 coordinates to the current 1100x730 CSS scene without changing the server's coordinate authority.
4. Keep arrival position stable when the worker marks a movement arrived and the scene snapshot switches to the canonical agent zone.
5. Preserve manual movement controls, filters, responsive layout, and reduced-motion preferences.
6. Handle missing/malformed waypoint JSON safely by falling back to the source/target zone anchors.
7. Ensure the visual clock runs only while at least one movement is active and is cleaned up on unmount.

## 3. Implementation sequence

1. Extend `GET /api/office/scene` to return active `queued/moving` records and the latest terminal movement records needed for short-lived arrival continuity, or return only active records if stable destination positioning is proven.
2. Define a typed movement snapshot contract in the office component.
3. Add pure waypoint parsing and distance-weighted interpolation helpers with boundary tests.
4. Derive each agent's scene position from its active movement; otherwise derive the current zone position.
5. Drive interpolation with `requestAnimationFrame` while active movements exist; stop the frame loop when none remain.
6. Keep the server authoritative: browser interpolation is presentation only and never writes arrival or canonical zone/status.
7. Add tests for start/midpoint/end interpolation, malformed JSON, single-point routes, and exact ETA boundary behavior.
8. Run CI migrations, movement domain and API integration tests, visualization tests, typecheck, and production build.

## 4. Acceptance criteria

- A manual move visibly travels through the exact persisted waypoint sequence.
- Motion progress is based on persisted `startedAt` and `durationMs`, not client-estimated random timing.
- Reloading mid-movement restores the correct in-progress visual position from the server snapshot.
- Reduced-motion users receive a stable destination/source transition without continuous animation.
- At server arrival, the agent settles at the destination with no visible jump back to the source.
- Browser code cannot alter route, ETA, arrival state, zone, or status.
- No task-driven autonomy or Three.js implementation is smuggled into this phase.

## 5. Deferred

- Task-triggered movement policy and autonomous destination selection.
- Collision avoidance, path reservations, dynamic obstacle navigation.
- Three.js/WebGL scene, GLTF character assets, skeletal animation, lighting/shadows, and GPU performance budgets.
- Real-time SSE/WebSocket transport; polling remains the interim snapshot transport.
