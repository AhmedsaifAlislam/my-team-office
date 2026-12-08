# MY TEAM — Virtual Office Rebuild

**Status:** Architecture approved for implementation; visual direction awaiting owner confirmation.  
**Working branch:** `feature/virtual-office-rebuild-20261208`  
**Base:** `fix/header-sidebar-scroll-20261207` at `6e9d9e94ec405419e4ec37b8c666b4df5601eb25`  
**Protected boundary:** Do not modify or merge `main`.

## 1. Product objective

Replace the current office-as-a-map experience with an operational virtual workplace. The office is a live projection of the canonical workforce runtime, not a decorative dashboard and not a second source of truth.

The experience must make it possible to understand, at a glance:
- who is working, waiting, planning, collaborating, on a break, or offline;
- what each agent is doing and which task/run caused that state;
- where the agent is in the office and where it is going;
- what is happening in each zone, meeting, and shared space;
- which actions are available to the owner and which require approval.

## 2. Source audit — current baseline

The current integration candidate already has:
- `src/components/office/OfficeMap.tsx`: an SVG isometric map with pan/zoom, drag-and-drop, zone filters, selected-agent actions, and basic CSS transform transitions;
- `src/app/page.tsx`: office data polling at 60-second intervals and calls to `/api/zones`;
- `src/app/api/agents/route.ts`: canonical agent/desk reads and capability-gated agent creation;
- `src/app/api/zones/route.ts`: transactional zone/desk updates and activity-event writes;
- `agents_v2`, `desks_v2`, and `activity_events_v2` as existing canonical tables;
- `src/components/office/PixelAgent.tsx`: a pixel sprite component, currently not the live map's agent renderer.

Current limitations:
- movement is effectively a persisted zone/coordinate change followed by a client-side transform; there is no persisted movement plan, waypoint/path model, or movement lifecycle;
- the map does not show a live timeline of task/run state, route progress, interactions, or zone occupancy;
- the home page refreshes on a 60-second timer, so it is not a live operational surface;
- current employee markers are minimal circles rather than expressive, role-aware characters;
- office scene, agent runtime, and activity feed do not yet share a formal real-time event contract.

## 3. Product architecture

### 3.1 One canonical workforce state

The database/runtime remains the source of truth. The browser must not invent agent status or task progress.

Each office projection is derived from:
- canonical agent identity and role;
- current runtime/task execution state;
- current zone and normalized position;
- active movement command and route progress;
- current conversation/meeting participation;
- latest durable activity event.

Never duplicate the agent registry or maintain a separate office-only employee record.

### 3.2 Office domain model

Introduce a versioned office simulation contract with:
- zones and their capacity/interaction rules;
- normalized world coordinates and named workstations;
- movement commands with origin, destination, waypoints, speed profile, lifecycle status, and timestamps;
- presence snapshots derived from runtime activity;
- interaction sessions for meetings/conversations;
- durable events with correlation IDs for movement, arrival, task start/finish, handoff, meeting join/leave, break, and error.

Persist durable state in the existing configured database through Drizzle migrations. Keep transient animation interpolation in the client only. A browser refresh must restore the same durable destination/state without replaying stale commands.

### 3.3 Backend services

Build a focused office domain layer instead of adding logic to React components:
- `office-state`: assembles one authorized, consistent scene snapshot;
- `office-movement`: validates destinations, occupancy, permissions, idempotency, and transitions;
- `office-presence`: projects runtime/task status into office presence;
- `office-events`: appends correlated, durable office events;
- `office-realtime`: publishes versioned updates using Server-Sent Events (SSE), with polling fallback and reconnect/resync semantics.

Mutations must use the existing fresh-permission and capability model. No client-provided status, role, task result, or completion timestamp is trusted. Movement commands must be idempotent and transactionally update the command, agent projection, and event log. Do not add a general-purpose agent executor or bypass the Approval Broker/Bridge boundaries.

### 3.4 Real-time contract

The scene endpoint returns a versioned snapshot and cursor. The event stream emits:
- `office.snapshot`
- `agent.presence.changed`
- `agent.movement.started`
- `agent.movement.progressed`
- `agent.movement.arrived`
- `agent.task.changed`
- `office.interaction.changed`

Clients reconnect with the last event cursor and request a fresh snapshot if a gap is detected. SSE is an update transport, not the persistence layer. A bounded polling fallback is required for unsupported/proxied environments.

## 4. Experience and interaction requirements

- A high-quality isometric office with distinct desks, work areas, meeting room, lounge, and shared spaces.
- Role-aware characters with readable nameplates, status indicators, subtle idle/work animations, and movement along visible paths.
- Clicking a character opens a useful employee inspector: current task, current run, status, model, recent events, energy/morale if supported by real data, and direct chat/workspace actions.
- Selecting a destination or dragging a character creates a validated movement command; the character walks along waypoints and arrives only when the backend confirms arrival.
- Zone occupancy and availability are derived from the server snapshot.
- Activity timeline and team roster stay synchronized with the scene.
- Reduced-motion support, keyboard-operable controls, touch support, responsive layouts, and clear loading/error/offline states.
- The visual treatment must be original and coherent with MY TEAM. Dribbble references are direction, not assets to copy.

## 5. Delivery sequence

1. **Contract and persistence:** schema/migrations, Zod validation, domain services, authorization, idempotent movement lifecycle, tests.
2. **Realtime foundation:** snapshot endpoint, SSE stream, cursor/reconnect semantics, fallback polling, event correlation.
3. **World renderer:** replace placeholder markers with expressive characters, office furniture/zones, path interpolation, camera controls, reduced-motion behavior.
4. **Interaction layer:** inspector, roster, activity timeline, task/run context, meetings, accessible movement controls.
5. **Hardening:** migration rehearsal on a disposable database, typecheck/build, API authorization tests, concurrency/idempotency tests, browser tests at 375/768/1024/1440 px, reconnect/offline tests, performance profiling.

Each delivery slice must be independently reviewable. No destructive migration, production DB write, data cleanup, or main merge is authorized by this feature branch.

## 6. Acceptance criteria

- All displayed agents map to canonical `agents_v2` identities; no owner account is rendered as an employee.
- An agent cannot occupy two incompatible workstations or exceed a zone's capacity.
- Concurrent/repeated movement requests cannot create duplicate commands or inconsistent positions.
- Movement state survives refresh/reconnect and is reconciled from the server.
- Runtime task state and office presence cannot contradict each other silently.
- Every state-changing command has an authenticated actor, correlation ID, durable event, and auditable outcome.
- Unauthorized sessions cannot inspect or mutate protected office state.
- A disconnected client clearly indicates stale data and resynchronizes without losing server state.
- Typecheck, production build, migration tests, API tests, and browser interaction tests pass before the PR is marked ready.

## 7. Explicit exclusions

- Do not introduce a second agent database or an office-only source of truth.
- Do not use fake productivity metrics or simulated task completions.
- Do not make employees move randomly merely to make the scene look busy.
- Do not trust the browser to mark a task/run complete.
- Do not expose arbitrary filesystem, network, shell, or Bridge execution capabilities.
- Do not merge to `main` or run migrations against the user's local/production database from this work.
