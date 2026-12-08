# MY TEAM — Virtual Office Rebuild
**Status:** 3D presentation and canonical snapshot foundation committed; simulation engine remains in progress.  
**Working branch:** \`feature/virtual-office-rebuild-20261208\`  
**Base:** \`fix/header-sidebar-scroll-20261207\` at \`6e9d9e94ec405419e4ec37b8c666b4df5601eb25\`  
**Protected boundary:** Do not modify or merge \`main\`.

## Owner decisions
- Visual direction: full 3D perspective office.
- Movement: intelligent automatic behavior with manual override.
- Dribbble references guide layout and interaction; do not copy assets.

## Current slice
- Replaced the old SVG circle map with a dedicated perspective 3D workspace: raised room boundaries, workstations, monitors, chairs, meeting room, cafeteria and lounge furniture, animated role-accented characters, roster, employee inspector, zoom, zone filters, and manual movement controls.
- Added authorized \`GET /api/office/scene\`, returning canonical agents, desks, and recent durable activity events. It excludes the owner and does not synthesize state.
- Connected the home page to the snapshot and reduced bounded refresh from 60 to 10 seconds while visible.
- Kept manual movement on the existing permission/capability-protected \`PATCH /api/zones\`.
- No new dependency, schema migration, database write, or main-branch change.

## Important boundary
This is a 3D presentation/snapshot foundation, **not** the finished simulation engine. Current character positions are derived from persisted zones; animation is presentation-only. Server-owned waypoints, pathfinding, collision avoidance, task-driven automatic movement, durable movement commands, meetings, SSE, and a real WebGL/Three.js renderer are not implemented. Do not describe them as complete.

## Next delivery sequence
1. Movement domain: durable commands, normalized coordinates, waypoints, lifecycle, idempotency, occupancy transactions, authenticated actor, correlation ID, durable event append.
2. Intelligent presence: derive movement intent from real task/run/meeting state; no random movement or fake task completion; explicit manual override policy.
3. Realtime: versioned snapshot + SSE, cursor/reconnect/resync, heartbeat, bounded polling fallback.
4. 3D engine: replace CSS perspective prototype with WebGL/Three.js after dependency/lockfile and performance validation; add orbit/pan, occlusion, collision-aware paths, animation state machine.
5. Inspector/collaboration: task/run context, recent events, meetings, interaction sessions, approval-aware actions.
6. Hardening: disposable DB migration rehearsal, typecheck/build, auth/concurrency/browser/reconnect/accessibility/performance tests.

## Acceptance
Canonical agent IDs only; no owner staff avatar; trusted task state only; idempotent concurrent moves; refresh-safe movement; authenticated audited mutations; authorization tests; stale/offline indication; passing typecheck/build/migration/API/browser/performance checks before PR ready.

## Exclusions
No second agent database, fake metrics, random movement, browser-trusted completion, arbitrary filesystem/network/shell/Bridge execution, destructive migration, production/local database write, or merge to \`main\`.
