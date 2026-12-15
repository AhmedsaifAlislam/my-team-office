# Virtual Office — Unified Delivery & Acceptance Roadmap

**Authority:** This is the only active virtual-office roadmap. All changes stay on `feature/virtual-office-unified-20261212` and PR #54.  
**Last audited:** 2026-12-15  
**Latest branch head:** `58fd9211723bcd69a46af63a7f33ef5d3b536ac1`.  
**PR state:** Draft / open / unmerged.  
**Protected boundaries:** Do not modify `main`, merge PR #54, run migrations on a user database, or publish a backend deployment without explicit owner approval.

## 1. Status vocabulary — mandatory

A feature must never be described simply as "done". Record four independent gates:

- **IMPLEMENTED** — source code exists on the unified branch and the relevant call path has been inspected.
- **CI VERIFIED** — relevant automated tests, disposable-database migrations, typecheck, and build passed on the stated commit.
- **BROWSER VERIFIED** — the actual Next.js application was exercised in a real browser; record browser, viewport, scenarios, and evidence.
- **OWNER ACCEPTED** — the owner reviewed the actual behavior and explicitly accepted it.

Passing one gate does not imply the next. A CI test is not browser evidence; a browser smoke test is not owner acceptance.

## 2. Audited baseline

The current branch head has a successful GitHub Actions run: [CI run #49638843253](https://github.com/AhmedsaifAlislam/my-team-office/actions/runs/49638843253). It passed disposable SQLite migrations, movement/API/integration/visualization/traffic/collision/workstation/scene/task-policy tests, TypeScript validation, and production build. The run includes the route-snapshot and pointer click/drag fixes recorded below.

| Capability | Source / CI status | Browser status | Owner status |
|---|---|---|---|
| Three.js/WebGL scene foundation, procedural room and characters | IMPLEMENTED; CI VERIFIED for pure scene/coordinate tests | NOT VERIFIED | NOT ACCEPTED |
| Furniture-aware A* and swept-segment checks | IMPLEMENTED; CI VERIFIED for covered geometry | NOT VERIFIED for complete rendered character body/all scene props | NOT ACCEPTED |
| Shared workstation desk/chair geometry and colliders | IMPLEMENTED; CI VERIFIED for parity assertions | NOT VERIFIED | NOT ACCEPTED |
| Room-local parking and no shared fallback | IMPLEMENTED; CI VERIFIED for allocator cases | Full-team drag scenario NOT VERIFIED | NOT ACCEPTED |
| Persistent employee workstation slot | IMPLEMENTED; migration/test CI VERIFIED | Actual seated placement NOT VERIFIED | NOT ACCEPTED |
| Atomic return-to-assigned-desks batch | IMPLEMENTED; CI VERIFIED for two-agent success, invalid-member rollback, idempotent replay | 4–8 agent browser scenario NOT VERIFIED | NOT ACCEPTED |
| Persisted route-cell reservations | IMPLEMENTED; CI VERIFIED for transactional create/release paths and reservation-key logic | Cross-instance contention NOT VERIFIED in browser | NOT ACCEPTED |
| Queue/retry/yield/deadlock/stale-reservation recovery | NOT IMPLEMENTED | NOT VERIFIED | NOT ACCEPTED |
| Work/idle/sit/break lifecycle and credible work animations | PARTIAL / NOT IMPLEMENTED as a complete lifecycle | NOT VERIFIED | NOT ACCEPTED |
| Manager/employee interactions, meetings, collaboration | SPECIFICATION ONLY | NOT VERIFIED | NOT ACCEPTED |
| Real-browser WebGL acceptance and visual comparison to references | NOT IMPLEMENTED | BLOCKED / NOT RUN | NOT ACCEPTED |

**Important limits in the current implementation:**
- Successful batch movement evidence covers two employees, not a complete 4–8 employee stress scenario or arbitrary multi-select drag to any room.
- Reservation rows currently reject a conflicting active cell claim; they do not yet implement queued waiting, scheduled retry, yielding, deadlock recovery, or orphan/expired reservation cleanup.
- Persisted route snapshots with malformed/missing waypoints now fail closed during route planning instead of filtering invalid points and silently connecting the surrounding points. This behavior is covered by the traffic test suite.
- Reservation keys still represent sampled centerline cells on a 48px grid. They are a coarse cross-transaction conflict guard, not a mathematically complete swept-capsule reservation system; close parallel routes in neighboring cells and multi-instance contention still need dedicated persistence-level tests.
- Shared desk/chair geometry is a meaningful parity improvement, not proof that every rendered collider (walls, glass, counters, plants, meeting furniture, character body/capsule and animation interpolation) is complete.
- A persistent workstation slot is not proof that the character visibly sits correctly at that workstation.
- CI does not create a real GPU/WebGL browser session and does not compare the rendered product to the supplied design references.

## 3. P0 — Collision-safe movement and spatial acceptance

**Goal:** No employee clips through any obstacle, shares a physical position with another employee, or teleports when routes are invalid.

### Required implementation and verification
1. Establish one coordinate contract across scene meshes, character body, pointer picking, navigation, persisted waypoints, and destination anchors.
2. Derive colliders from the same definitions as all rendered geometry: perimeter/room walls, glass, door openings, desks, chairs, counters, meeting furniture, plants, and other blocking props.
3. Validate the complete character footprint/capsule (not only its center), including head/shoulder clearance and animation/render interpolation.
4. Validate every path edge and every interpolated animation segment with swept collision checks; reject or safely replan invalid drag/drop targets.
5. Test every doorway, room transition, narrow passage, furniture boundary, occupied workstation, and CSS fallback.
6. Resolve input arbitration: dragging a character must not accidentally pan/rotate the camera; camera gestures must not move an employee.
7. Add browser scenarios that move each employee around the complete scene and attempt deliberately blocked drops.

### Acceptance
- No clipping through any rendered blocking object during movement or at rest.
- No two characters occupy/intersect the same physical space.
- Invalid drops are rejected or routed to a valid reachable point; never teleport or draw a straight-line shortcut.
- Rendered trajectory matches the persisted server route and canonical final position.
- Drag and camera controls are independently usable.

**Current status:** PARTIAL implementation + CI coverage; browser verification and owner acceptance remain open.

## 4. P0 — Complete multi-agent traffic control

**Goal:** Movement remains safe under simultaneous commands, not only sequential happy paths.

### Required implementation
1. Keep destination and route reservations transactional and database-enforced.
2. Add explicit movement states for queued/waiting, moving, arrived, cancelled, blocked/failed, and retrying where appropriate.
3. When a route cell is unavailable, queue safely with deterministic priority/fairness and bounded retry/backoff; do not silently fail or overlap.
4. Add yielding/replanning for opposing traffic and narrow passages.
5. Add deadlock detection and deterministic recovery; ensure retries cannot oscillate forever.
6. Add reservation lease expiry and orphan recovery, with safe cleanup after worker/server restart.
7. Release reservations exactly once on arrival, cancellation, terminal failure, timeout, and deletion; preserve audit history.
8. Ensure route conflict decisions are correct across concurrent DB transactions and multiple application instances.
9. Add tests for 4–8 agents, simultaneous conflicting routes, narrow doorways, opposing traffic, retries, cancellation during wait, worker restart, expired reservations, and deadlock recovery.

### Acceptance
- No two active agents own conflicting physical route cells or destinations.
- A blocked request waits/retries or reaches a clear terminal failure; it never teleports.
- Queue fairness and retry bounds are deterministic and observable.
- Reservations recover after restart and cannot remain orphaned indefinitely.
- Full-team tests pass against disposable SQLite; multi-instance contention is tested at the persistence boundary.

**Current status:** PARTIAL reservation foundation; queue/retry/yield/deadlock/expiry recovery NOT IMPLEMENTED.

## 5. P1 — Employee workstation lifecycle

**Goal:** Each employee has a stable home desk and behaves like a working team member.

### Required implementation
- Persist a stable employee-to-workstation relationship independent of array order.
- On initial load and return-to-work, place each employee at their own assigned workstation, correctly aligned with chair, monitor, and desk.
- Implement explicit states and transitions: working/seated, idle, waiting, blocked, review, meeting, break, returning.
- Add corresponding animation/pose behavior and ensure the visual state matches canonical server state.
- Prevent non-owners from occupying another employee's chair; surface missing/duplicate assignment errors rather than silently substituting another desk.
- Persist/reconstruct state across reload and runtime-worker reconciliation.

### Acceptance
- All employees load at distinct assigned desks, facing the correct direction and visibly seated.
- Task state and visual behavior remain synchronized through reload, movement, and worker restart.
- No two employees can occupy one workstation.

**Current status:** Persistent workstation slot is implemented and CI-tested; full sitting/working lifecycle and browser proof are outstanding.

## 6. P2 — Manager, employee, and team interactions

Use [INTERACTION_ENGINE_ROADMAP.md](./INTERACTION_ENGINE_ROADMAP.md) as the domain specification. It is a specification, not implementation evidence.

Required sequence:
1. Add persistent interaction/session records and append-only events.
2. Add invitation/acceptance and participant lifecycle APIs with authorization/idempotency.
3. Reserve every participant's destination and every meeting seat atomically before dispatch.
4. Add manager check-ins/reviews, employee collaboration, and team meetings.
5. Add synchronized arrival/start/completion/cancellation, contextual animations, and atomic reservation release.
6. Add UI visibility for meeting attendance, waiting, blocked participants, and outcomes.

**Acceptance:** no double-booked participant/seat; no participant moves until all required resources are reserved; failed routes wait/fail safely; completion releases all reservations and restores each participant's next valid work state.

**Current status:** SPECIFICATION ONLY.

## 7. P0/P1 browser acceptance campaign

The browser campaign is a release gate, not a final afterthought. It must run before declaring the virtual office complete.

Minimum scenarios:
- Initial scene load, WebGL initialization, fallback behavior, console/network errors.
- Camera rotate/pan/zoom and independent employee drag.
- Every character traverses every room/doorway and passes obstacle-boundary tests.
- Drag all 4–8 employees into the office simultaneously; verify distinct positions and no overlap.
- Return all employees to assigned workstations; verify actual seated alignment.
- Two-way and crossing traffic in narrow corridors; blocked route, queue, retry, cancel, arrival, and reload.
- Refresh/restart while a movement and while a queued reservation exist.
- Compare actual viewport screenshots with the supplied Dribbble references; document deviations rather than claiming visual parity.
- Record browser/version, viewport, GPU/WebGL availability, test data, screenshots, console errors, and pass/fail per scenario.

**Tooling gate:** Add and configure Playwright (or an equivalent real-browser harness) in CI if repository/runtime support permits. A test that mocks WebGL or only checks pure coordinate helpers must be labelled as such; it cannot satisfy browser/WebGL acceptance.

**Execution limitation at this audit:** No browser-driving tool/session is available in this workflow. Therefore no browser run, screenshot, or visual acceptance is claimed. Do not fabricate evidence. The owner/local browser run or a configured browser automation runner is required.

## 8. Product design reference gate

The target is one integrated product, not a bare 3D canvas:
- Operations dashboard: agent status, tasks, occupancy, activity, controls, and useful information hierarchy.
- Living office: coherent spatial layout, recognizable workstations, characters, room zones, lighting, shadows, and readable state.
- Interaction model: selection, inspection, drag, camera, task-driven movement, and safe recovery.
- Operational analytics: occupancy and movement state derived from canonical backend data, never decorative/mock metrics presented as live.

References:
- [LEVELS AI Office Manager Dashboard](https://dribbble.com/shots/27582074-LEVELS-AI-Office-Manager-Dashboard)
- [Office Workspace Management Dashboard](https://dribbble.com/shots/27662469-Office-Workspace-Management-Dashboard)
- [Guildhall — A Pixel Office for AI Agents](https://dribbble.com/shots/27789814-Guildhall-A-Pixel-Office-for-AI-Agents)
- [Spacetihq — Workspace Optimization](https://dribbble.com/shots/26240290-Spacetihq-dashboard-office-workspace-optimization)
- [Spacetihq — Office Workspace](https://dribbble.com/shots/25775994-spacetihq-dashboard-office-workspace-optimization)

Do not claim visual alignment until actual browser screenshots have been reviewed side by side against these references.

## 9. Execution order and working agreement

1. **Freeze feature expansion.** Do not start meetings, decorative features, or unrelated dashboard work while P0 movement defects remain.
2. **Close P0 collision and input arbitration** as one coherent vertical slice.
3. **Close P0 multi-agent traffic control** including queue/retry/yield/recovery and full-team tests.
4. **Close P1 workstation lifecycle** with real seated behavior and reload persistence.
5. **Run browser acceptance** and reference comparison; fix all release-blocking defects.
6. Obtain explicit owner acceptance.
7. Only then proceed to P2 interactions/meetings and broader product polish.

For every work batch: inspect current source and call paths → define acceptance tests → implement on this branch → run focused tests and full CI → inspect diff → record exact status/evidence. Do not create a new branch for each phase. Do not call a batch complete until its stated acceptance evidence exists.

## 10. Repository and release boundaries

- Active branch: `feature/virtual-office-unified-20261212`.
- Single integration PR: [#54](https://github.com/AhmedsaifAlislam/my-team-office/pull/54).
- Keep PR #54 Draft until P0 browser acceptance and owner approval.
- Do not change `main` or merge PR #54 without explicit approval.
- Use disposable CI databases only; never point tests at the user's local/production SQLite files.
- GitHub Pages is a separate static demo. It is not the Next.js + SQLite application and is not a preview of this branch.
- Do not claim an online preview or deploy a backend unless an actual deployment target is configured and the owner explicitly requests it.
- Keep this roadmap and PR description synchronized. Historical phase documents are context only and cannot override this roadmap.
