# MY TEAM — Virtual Office Rebuild

**Status:** True WebGL/Three.js office renderer and durable waypoint movement are implemented; autonomous task-driven behavior and browser acceptance remain open.  
**Working branch:** `feature/virtual-office-rebuild-20261208`  
**Base:** `fix/header-sidebar-scroll-20261207` at `6e9d9e94ec405419e4ec37b8c666b4df5601eb25`  
**Protected boundary:** Do not modify or merge `main`.

## Owner decisions

- Visual direction: full 3D office, not a flat dashboard.
- Movement: intelligent automatic behavior with manual override.
- Dribbble references guide layout and interaction; do not copy assets.

## Completed slices

- Replaced the legacy SVG map with a full WebGL scene using Three.js: 3D room layout, walls, desks, monitors, chairs, meeting room, cafeteria, lounge, plants, perspective camera, lighting, and shadows.
- Added procedural low-poly staff characters with role colors, name labels, selection rings, and walking animation.
- Added camera orbit/pan, zoom, raycast selection, and manual drag-to-zone.
- Kept the existing office inspector, roster, filters, profile/chat links, and authenticated movement command flow.
- Added a CSS-perspective fallback for unavailable WebGL or context loss.
- Added durable movement commands, server-authored waypoints/ETA, idempotency, lifecycle APIs, transactional arrival reconciliation, and runtime-worker integration.
- Added waypoint-based interpolation and arrival continuity using persisted movement snapshots.
- Added reduced-motion support, lazy-loaded Three.js, capped device pixel ratio, on-demand idle rendering, and renderer resource cleanup.

## Validation

- Phase 3 passed CI run `48082581651`.
- Phase 4 passed CI run `48084089570`: disposable migrations, movement domain tests, API/SQLite integration, waypoint tests, WebGL coordinate tests, TypeScript, and production build.
- CI does not run a real GPU/WebGL browser test. Local browser acceptance remains required.
- No local or production database was migrated or modified by this work.

## Remaining work

- Task-aware autonomous movement policy and destination selection.
- Collision avoidance and spatial reservations.
- Meetings, shared board interactions, realtime transport.
- Detailed GLTF assets, advanced character rigs, and visual polish.
- Browser-driven functional and performance acceptance on the local RTX 5060 machine.

