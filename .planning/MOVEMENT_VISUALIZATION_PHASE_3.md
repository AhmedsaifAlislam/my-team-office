> **Historical document notice (2026-12-15):** This phase record belongs to the earlier `feature/virtual-office-rebuild-20261208` / PR #40 workstream. It is retained as implementation history, not as the active roadmap or proof of current product acceptance. The authoritative status and remaining gates are in [docs/virtual-office/UNIFIED_ROADMAP.md](../docs/virtual-office/UNIFIED_ROADMAP.md). "Implemented"/"CI passed" below refers only to the scoped historical phase and its stated tests; it does not mean browser/WebGL verified or owner accepted. Do not use this document to report the current office as complete.

---

# Movement Visualization — Phase 3

**Branch:** `feature/virtual-office-rebuild-20261208`  
**PR:** #40 (Draft)  
**Status:** Implemented and validated in CI run `48082226710` (all steps passed)  
**Boundary:** Interim CSS-perspective renderer only. This is not WebGL/Three.js.

## 1. Implemented

- `GET /api/office/scene` now includes active `queued/moving` movement snapshots and recently arrived movements (two-minute continuity window).
- The scene API projects only presentation-safe movement fields. It does not expose actor IDs, task IDs, correlation IDs, or idempotency keys.
- Added a typed, client-safe movement snapshot contract and pure helpers in `src/lib/office/movement-visualization.ts`.
- Waypoints are parsed defensively. Malformed JSON, invalid points, and missing route endpoints fall back to, or are normalized against, persisted origin and destination.
- Agent positions are interpolated by cumulative route distance using persisted `startedAt`, `durationMs`, and waypoint order.
- Normalized 0..1000 coordinates are mapped into the current 1100x730 CSS scene. Static zone positions use the same anchors and deterministic agent offsets, preventing a snap after the arrival continuity window expires.
- The browser animation clock uses `requestAnimationFrame` only while active movements exist, and cancels the frame on cleanup.
- `prefers-reduced-motion` disables the continuous animation clock and character bobbing.
- The browser remains presentation-only. It does not change ETA, movement lifecycle, canonical zone, or agent status.
- Added pure interpolation tests and expanded disposable-SQLite integration coverage to verify scene snapshot shape and that private movement metadata is not exposed.

## 2. Validation

The following must pass on the final PR head before Phase 3 is accepted:
- Disposable SQLite migrations
- Movement domain and API/SQLite integration tests
- Movement visualization helper tests
- TypeScript validation
- Production build

Browser-driven visual acceptance and real-browser reload-mid-movement checks are not yet available in CI and must not be claimed as passed.

## 3. Acceptance boundary

- A manual move follows the persisted server-authored waypoint route.
- Reloading during movement reconstructs progress from the server snapshot.
- At server arrival, the agent remains at the destination; the recent-arrival snapshot bridges the transition, and the canonical zone anchor matches the same destination.
- No client-generated route, random ETA, or client-side arrival write is used.
- Manual movement, roster, filters, and current responsive layout remain in place.

## 4. Deferred

- Task-triggered movement policy and autonomous destination selection.
- Collision avoidance, path reservations, dynamic obstacle navigation.
- Three.js/WebGL scene, GLTF character assets, skeletal animation, lighting/shadows, and GPU performance budgets.
- Real-time SSE/WebSocket transport; bounded polling remains the interim snapshot transport.
- Browser-driven interaction tests and visual/performance acceptance.
