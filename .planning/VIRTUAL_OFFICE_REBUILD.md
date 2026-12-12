# MY TEAM — Virtual Office Rebuild

**Status:** True WebGL/Three.js office renderer, persisted waypoint movement, and deterministic task-driven movement are implemented. Local browser acceptance and advanced simulation features remain open.  
**Working branch:** `feature/virtual-office-rebuild-20261208`  
**Base:** `fix/header-sidebar-scroll-20261207` at `6e9d9e94ec405419e4ec37b8c666b4df5601eb25`  
**Protected boundary:** Do not modify or merge `main`.

## Owner decisions

- Visual direction: full 3D office, not a flat dashboard.
- Movement: intelligent automatic behavior with manual override.
- Dribbble references guide layout and interaction; do not copy assets.

## Completed

- Full WebGL office scene using Three.js: 3D room layout, walls, desks, monitors, chairs, meeting room, cafeteria, lounge, plants, perspective camera, lighting, and shadows.
- Procedural low-poly staff characters with role colors, name labels, selection rings, and walking animation.
- Camera orbit/pan, zoom, raycast selection, and manual drag-to-zone.
- Existing inspector, roster, filters, profile/chat links, and authenticated manual movement controls retained.
- CSS-perspective fallback for unavailable WebGL or context loss.
- Durable movement commands, server-authored waypoints/ETA, idempotency, lifecycle APIs, transactional arrival reconciliation, and runtime-worker integration.
- Persisted waypoint interpolation and arrival continuity; reloads restore movement progress.
- Task-driven autonomous movement:
  - ASSIGNED / IN_PROGRESS -> desk
  - BLOCKED / REVIEW -> boardroom
  - highest priority, then earliest due date, newest update, stable task ID
  - manual movement overrides task movement until the task is updated afterward
  - active movements are never overwritten; canonical zone changes only on arrival reconciliation
- Reduced-motion support, lazy-loaded Three.js, capped device pixel ratio, on-demand idle rendering, and resource cleanup.

## Validation

- Phase 3: CI run `48082581651` passed.
- Phase 4: CI run `48084089570` passed: migrations, movement/API integration, waypoint tests, WebGL coordinate tests, TypeScript, production build.
- Phase 5: CI run `48085016335` passed: task movement policy tests, task-driven movement/SQLite integration (deduplication, arrival, manual override/resumption), all previous movement tests, TypeScript, and production build.
- CI does not run a real GPU/WebGL browser test. Local browser acceptance remains required.
- No local or production database was migrated or modified by this work.

## Remaining

- Local browser/WebGL visual acceptance and performance review.
- Collision avoidance and spatial reservations.
- Meetings, shared board interactions, and realtime transport.
- Detailed GLTF assets, advanced character rigs, and visual polish.
- Automated browser interaction tests and concurrent movement stress tests.
