# MY TEAM — Virtual Office Rebuild

**Status:** Movement domain and waypoint visualization phases implemented; real WebGL/Three.js renderer remains next.  
**Working branch:** `feature/virtual-office-rebuild-20261208`  
**Base:** `fix/header-sidebar-scroll-20261207` at `6e9d9e94ec405419e4ec37b8c666b4df5601eb25`  
**Protected boundary:** Do not modify or merge `main`.

## Owner decisions

- Visual direction: full 3D office, not a flat dashboard.
- Movement: intelligent automatic behavior with manual override.
- Dribbble references guide layout and interaction; do not copy assets.

## Completed slices

- Replaced the legacy SVG circle map with a CSS-perspective workspace prototype containing room zones, desks, monitors, chairs, meeting room, cafeteria, lounge, staff representations, roster, inspector, zoom, filters, and manual controls.
- Added an authorized canonical office scene API for agents, desks, events, and presentation-safe movement snapshots.
- Added the durable movement domain: additive SQLite schema, server-authored normalized routes and ETA, idempotent commands, one-active-movement constraint, authenticated history/cancel APIs, and transactional arrival reconciliation.
- Connected the runtime worker to due-arrival reconciliation and prevented periodic presence updates from overwriting active movements.
- Connected manual UI movement to `POST /api/office/movements`; the new office no longer uses legacy `PATCH /api/zones` to move agents.
- Implemented waypoint-based visual interpolation using persisted `startedAt`, `durationMs`, and waypoints. Reloads restore movement progress from the scene snapshot.
- Added short-lived arrived-movement continuity so the character settles at the destination without jumping when canonical agent state changes.
- Added reduced-motion handling and pure visualization tests, plus disposable-SQLite integration coverage for the scene snapshot contract.

## Validation

- CI run `48082226710` passed disposable migrations, movement domain tests, API/SQLite integration tests, visualization interpolation tests, TypeScript validation, and production build.
- No browser-driven visual acceptance or performance test has been run yet.
- No local or production database was migrated or modified by this work.

## Important boundary

The current renderer is still CSS perspective. It is **not** a true WebGL/Three.js scene and must not be described as full 3D. Task-driven autonomous movement, collision-aware path reservations, meetings, realtime transport, real 3D geometry/lighting/character rigs, and browser/performance acceptance remain future phases.
