# MY TEAM — Master Engineering Roadmap

> **Document type:** Master execution plan and single progress register  
> **Status:** Active — implementation in progress; validation and stage sign-off intentionally deferred  
> **Working branch:** `fix/stage-8-capability-governance` with focused child branches for Stages 9–10  
> **Protected branch:** `main` — no direct changes or merges without explicit owner approval  
> **Last updated:** 2026-12-05

---

## 1. Purpose and operating rules

This roadmap consolidates the product direction, the existing P0/P1 specifications, the architecture blueprint, the forensic findings, and the defects reported during hands-on use. It is the top-level plan for completing MY TEAM as a functioning AI workforce operating system, not merely an office UI.

### Execution policy

1. **Complete all ten stages before the final validation campaign.** We are behind the original deadline, so we are deferring test execution and formal stage approvals until the roadmap implementation is complete. We are not reducing analysis, code review, data-safety, or engineering standards.
2. Before each implementation batch, inspect the current source, callers, data model, API contracts, permissions, and dependencies. Do not implement from assumptions or old reports alone.
3. After each batch, review the actual diff and trace affected call paths. Record known risks and unresolved dependencies. This is code review, not a substitute for the deferred test campaign.
4. Keep changes small, scoped, and traceable. Use focused branches/PRs. Do not silently combine unrelated work.
5. Preserve user data and legacy data. No destructive migration, legacy-table removal, production migration, or irreversible data operation without backup, a documented rollback path, and explicit approval.
6. Do not modify or merge `main` without explicit approval.
7. OpenCode is **validation-only** for now: it may pull branches and run checks when requested, but must not edit, format, commit, or push code.
8. A feature is not called complete merely because its code exists. Until final validation, use the statuses below and do not claim a stage is accepted.

### Progress statuses

- `NOT STARTED` — not yet investigated.
- `ANALYSIS` — source and dependencies are being inspected.
- `IMPLEMENTED` — code changes are present and reviewed at source/diff level; runtime validation is still pending.
- `DEFERRED VALIDATION` — implementation is ready for the final test campaign; not accepted.
- `BLOCKED` — a dependency, missing decision, or external system prevents safe progress.

**No stage receives `ACCEPTED` until the final validation campaign and owner review are complete.**

---

## 2. Ten-stage delivery plan

The stages are ordered by dependency. Some implementation work may be prepared in parallel only where the underlying contracts are stable; integration order remains controlled.

### Stage 1 — Foundation, security, identity, and data recovery

**Objective:** Ensure the application has a reliable identity model, protected entry points, and recoverable workforce data before building further functionality.

**Scope**
- Reconcile the P0 authentication and authorization layer: JWT/session lifecycle, centralized permissions, owner checks, bridge-token validation, and fail-closed behavior.
- Establish one canonical agent identity and a safe legacy-ID adapter. Verify that all APIs and UI components resolve the same canonical records.
- Recover legacy `agents` and desk coordinates into canonical `agents_v2` / `desks_v2` without duplicate or destructive writes.
- Resolve the actual legacy database source (`DATABASE_PATH`) versus canonical target (`DATABASE_URL`); explicitly support separate source and target databases where that is the real deployment topology.
- Make `/api/state` return resolved state, not an unresolved Promise.
- Verify agent color/persona/status/role mappings against schema constraints and runtime model registry; do not rely on arbitrary defaults.
- Document backup, migration, idempotency, row-count reconciliation, and rollback procedures.
- Preserve legacy tables and records until final migration acceptance.

**Known findings to resolve**
- P0 security implementation was reported by OpenCode but has not yet been independently validated.
- The owner login route contained a predictable default password (`sultan`) and non-constant-time string comparison; the fallback was removed, password comparison is timing-safe, and production now requires an explicit strong session secret.
- The recovery script now opens `DATABASE_PATH` as a separate local SQLite source and writes only to `DATABASE_URL`; it rejects remote source URLs and fails when an explicitly configured source is missing.
- Remote production targets now require `DATABASE_AUTH_TOKEN`; migration and Drizzle config entrypoints load `.env` before reading configuration.
- Legacy aliases are shared between authentication and recovery; copied foreign-key references are canonicalized before inserts, and duplicate alias rows are hidden when their canonical row exists without deleting legacy data.
- Desk recovery allocates in-bounds non-overlapping positions where the current floor has capacity; over-capacity records are preserved and logged.
- Legacy role aliases were not all normalized, and unknown role codes previously defaulted to `ops_manager`, which could grant unintended permissions. Unknown roles now resolve to a zero-permission `custom_agent` until explicitly mapped.
- Migration execution previously had no explicit production guard or automatic local-file backup; safeguards are now added, with remote targets requiring an acknowledged provider-side backup.
- Agent visibility failures were reported after P1 changes.

**Acceptance evidence (deferred to final validation)**
- All protected routes enforce the intended permissions and reject unauthenticated/unauthorized requests.
- Every expected legacy agent is represented exactly once in canonical data, with stable identity and desk coordinates.
- State, agent directory, and office data APIs agree on the same canonical workforce.
- Migration is repeatable/idempotent, preserves legacy records, and has a tested rollback path.

**Current status:** `IMPLEMENTED — SOURCE/TARGET AND IDENTITY RECOVERY HARDENING` (separate DATABASE_PATH source and DATABASE_URL target; remote libSQL auth token; dotenv loading; fail-closed source validation; shared canonical alias mapping; pre-insert foreign-key reference normalization; duplicate alias filtering; and collision-aware desk recovery implemented. Model registry validation, migration-journal timestamp semantics, full content-level reconciliation, backup/restore verification, migration execution, and final runtime validation remain open; not accepted).

---

### Stage 2 — Canonical architecture and data contracts

**Objective:** Remove split-brain application architecture and make all features use stable canonical services and contracts.

**Scope**
- One database access layer and one configured database target; eliminate runtime use of the legacy `better-sqlite3` layer only after all callers and data are safely migrated.
- One canonical activity/event data model; reconcile `activity_events_v2` and `agent_activities_v2`, including producer/consumer consistency, event kind, risk, and correlation metadata.
- Canonical schemas and migrations for tasks, windows, discussions/messages, memories, inbox/orders/approvals, audit, usage, settings, and bridge jobs as required by actual code usage.
- Align human/agent/system discussion actor representation with foreign keys; never create synthetic human agent IDs to satisfy schema constraints.
- Standardize repository/service boundaries, API response shapes, validation, error handling, pagination, and timestamps.
- Make migrations ordered, idempotent where possible, environment-aware, and reversible or recoverable.
- Audit every remaining import and API caller before removing compatibility adapters.
- Reconcile the actual Drizzle/libSQL dialect and schema with SQL migration files; avoid assumptions copied from a PostgreSQL-only blueprint.

**Known findings to resolve**
- The competing `src/lib/db` better-sqlite3 runtime layer and dependency have been removed; canonical runtime access uses Drizzle/libSQL.
- The recovery path now supports a separate local `DATABASE_PATH` source and `DATABASE_URL` target, including remote libSQL authentication; no copy or migration has been executed yet.
- P1 added new tables and migrations; schema/migration alignment and the migration journal still require source review and final reconciliation.
- `discussion_messages_v2` Drizzle schema included `role` and `seq` while the initial SQL migration did not; migration `0005` now adds both columns.
- Human chat messages were written with synthetic `agent_id='saif-user'` despite the agent foreign key; migration `0006` makes the actor nullable and converts old synthetic IDs to role-based human actors.
- Discussion, private channel, and agent-memory read paths did not consistently enforce participant/owner scope; scope checks are now applied at the API boundary.
- Canonical and legacy activity history must be copied after canonical agents exist; migration `0001` no longer assumes the legacy activity table exists in the target database. Runtime event reads now share one bounded `listActivityEvents` service across `/api/events` and `/api/agents/activities`.
- Window upsert code targeted `(id, user_id)` even though only `id` is unique; bridge/window mutation handlers also relied on a better-sqlite3-style `changes` result instead of libSQL `RETURNING` rows.
- Some bridge job API handlers returned unresolved promises instead of awaited data.
- Historical P1 acceptance criteria mention deleting `agent_activities_v2`; do not drop it until data has been reconciled and no consumers remain.

**Acceptance evidence (deferred)**
- No production code path writes to a competing database or activity store.
- All data models and migrations agree; old data is accounted for.
- All API callers use canonical contracts; compatibility shims are explicitly documented and have removal criteria.

**Current status:** `IMPLEMENTED — CANONICAL DB AND EVENT READ SERVICE` (the competing better-sqlite3 layer is removed, runtime DB access is canonical Drizzle/libSQL, activity read APIs use one bounded service, and legacy recovery supports separate source/target configuration. Remaining: full activity producer/consumer inventory, migration/schema reconciliation, API contract sweep, and source/target row reconciliation; validation deferred).

---

### Stage 3 — Workforce directory and interactive office

**Objective:** Restore and complete the workforce experience so employees are visible, movable, assignable to workspaces/desks, and persistent.

**Scope**
- One employee directory as the source of truth for Sidebar, office scene, chat dock, employee profile, and task assignee selectors.
- Restore all expected agents and correct avatar, name, role, status, persona, color, and current task rendering.
- Implement actual movement/drag-and-drop of employees inside the office scene, not just menu/sidebar movement or zone buttons.
- Clarify and implement both employee movement and window movement as distinct interactions.
- Persist desk/zone/position changes to canonical APIs and restore them after reload.
- Implement desk assignment and collision/overlap rules; ensure default coordinates do not stack all employees at (0,0).
- Connect the live office UI to the canonical Window Registry while retaining intentional ephemeral UI state locally.
- Keep keyboard accessibility and usable touch interactions where supported.

**Known findings to resolve**
- `/office` previously rendered a separate `OfficeScene.tsx` dashboard while `/` rendered `OfficeMap.tsx`; both now reuse the canonical interactive office page.
- The office map previously lacked pointer drag/drop and ignored persisted desk coordinates; Stage 3 added employee drag/drop, persisted desk positions, bounds/collision checks, and grid alignment.
- Employee window controls used the per-agent preferences API and only supported arrow-based ordering; drag reordering is now available while preserving the existing persisted preferences contract.
- Sidebar profile links used name-based remapping that could replace canonical database IDs with legacy slugs; links now preserve the API's actual agent ID.
- The user reported: all employees disappeared; movement inside the office did not work as expected; assignment failed.

**Acceptance evidence (deferred)**
- Every canonical agent appears consistently in office, sidebar, directory, and assignee controls.
- Drag/move, zone change, desk assignment, and window arrangement persist across reload and sessions as designed.
- No overlap, clipping, inaccessible controls, or stale employee identity.

**Current status:** `IMPLEMENTED — CORE INTERACTIONS` (canonical directory links, duplicate legacy-alias filtering, unified office routes, employee drag/drop with persisted desk positioning, collision/capacity handling, atomic agent+desk creation, and window drag ordering implemented; Window Registry integration, full directory/profile consistency, employee-map keyboard/touch coverage, reload and responsive validation remain open).

---

### Stage 4 — Task management and assignment lifecycle

**Objective:** Turn task APIs into a complete operational workflow that agents and the owner can use.

**Scope**
- Complete canonical task CRUD and lifecycle: inbox/backlog, assigned, in progress, blocked, review, done, archived, cancelled (align exact status vocabulary across schema/API/UI).
- Build the actual task UI: task list/board, detail view, create/edit, filters, search, sorting, priority, due date, project, evidence, next action, and activity history.
- Support assignment and reassignment to canonical agents, owner, or unassigned state with server-side existence and permission checks.
- Enforce allowed state transitions and record actor, timestamps, and reasons.
- Connect task creation/assignment/status events to the activity stream and runtime event system.
- Add notification/attention behavior without creating duplicate tasks or duplicate events.
- Migrate legacy task data and all task producers/consumers to the canonical table.

**Known findings to resolve**
- P1 introduced `tasks_v2` and API routes, and the recovery branch added assignee existence checks to POST/PATCH.
- `/tasks` already existed in the branch; this batch aligned its controls with separate create/manage capabilities and only exposes valid next-state choices.
- `CAN_CREATE_TASKS` was incorrectly treated as global task-management authority, which let idea-scout-like roles inherit broad visibility/assignment scope. Global management now requires the management capability; task creators can create their own work, while assignment to other agents remains manager-only.
- DELETE previously archived a task by ID without checking whether a non-manager agent owned or was assigned that task. Archive now uses the same actor-scope resolver as task reads and updates.
- The lifecycle vocabulary, normalized status/priority values, actor scope, and activity events are represented in the canonical API; task create/update/archive operations now enqueue durable runtime events transactionally, assignment changes notify both previous and new assignees, and a per-task activity history panel is available.

**Acceptance evidence (deferred)**
- Owner and authorized agents can create, assign, update, review, complete, and reopen tasks within permitted transitions.
- Invalid/nonexistent assignees are rejected; unassignment works intentionally.
- Every material task change is visible in activity history and has correct authorization.

**Current status:** `IMPLEMENTED — CORE LIFECYCLE + NOTIFICATION HISTORY` (task workspace and core API lifecycle are present; create/manage authorization is separated; self-service assignment is restricted; archive is actor-scoped; create capability is exposed separately; create/update/archive activity and runtime events are persisted transactionally; assignee changes notify previous and new assignees; and per-task activity history is available. Dedicated review approvals, due-date reminders, richer evidence attachments, and final validation remain open).

---

### Stage 5 — Conversations, channels, and communication routing

**Objective:** Provide dependable direct and group communication with consistent history and routing.

**Scope**
- Unify all chat entry points (full chat, docked chat, employee profile, office actions) around canonical discussions/messages.
- Inventory every caller of legacy `/api/chat` before deprecation/removal; do not strand any consumer.
- Preserve message ordering, optimistic UI reconciliation, streaming/partial responses where supported, retries, error states, and duplicate-send protection.
- Support direct and group conversations with canonical participant identity and access control.
- Ensure chat history synchronizes between Dock and `/chat`, and that switching agents never leaks another conversation's messages.
- Route user messages to the selected agent and any delegated agent through explicit, auditable handoff contracts.
- Record conversation events in the unified activity stream.

**Known findings to resolve**
- The full chat UI sent team-channel messages through the per-agent direct-chat endpoint with a `channelId` field that the server did not honor; this could write a team message into a private direct thread. Team messages now use `POST /api/messages` and persist to `messages_v2`.
- The deprecated `/api/chat` route returns 410; the active team UI no longer uses the legacy `api.chat(...)` path. Remaining consumers still require a final repository-wide caller audit.
- Direct-chat POST previously allowed an agent with discussion permission to write into another agent's direct conversation. It now requires an agent session to match the target agent identity; deterministic discussion creation now uses conflict-safe insert and re-reads the canonical thread to handle concurrent first messages.
- Channel messages had no sequence column; new migration `0008` adds `messages_v2.seq`, with atomic sequence allocation for channel writes and history reads ordered chronologically.
- Discussion message sequence allocation previously occurred outside a transaction; inserts, sequence allocation, discussion timestamps, and activity events now commit together.
- Direct/group message IDs previously depended on timestamps and could collide under concurrent sends; new writes use generated IDs.
- Full chat and open dock conversations now refresh persisted history periodically so separate sessions converge without relying solely on browser-local events.
- Dock/full-page optimistic reconciliation and cross-entry-point behavior still require browser regression coverage.

**Acceptance evidence (deferred)**
- No accidental cross-agent or cross-channel history; team messages persist only in the team channel.
- Direct/group chat works from all entry points with consistent persisted history and sequence order.
- Agent sessions cannot write into another agent's private direct conversation.
- Every user/agent message write is represented in the activity stream with a conversation correlation ID.
- No active consumer depends on the deprecated 410 endpoint.

**Current status:** `IMPLEMENTED — CORE ROUTING AND DIRECT-THREAD SAFETY` (team-channel routing, direct-chat identity isolation, race-safe canonical thread creation, ordered message persistence, transactional discussion writes, private-channel membership checks, activity auditing, and bounded cross-session refresh implemented; storage remains separated between discussion_messages_v2 and messages_v2 by conversation type; full repository-wide deprecated-endpoint caller audit and browser chat regression remain open).

---

### Stage 6 — Agent memory, knowledge, and context retrieval

**Objective:** Give each agent useful, persistent, traceable context while enforcing isolation and controlled sharing.

**Scope**
- Define separate scopes for agent-private memory, shared team memory, project knowledge, and conversation context.
- Implement memory CRUD, provenance/source, importance, freshness, retention, correction, and deletion/forgetting semantics.
- Ensure retrieval uses the correct agent/user/project scope and never leaks private memory across agents.
- Integrate retrieval into chat and autonomous execution with bounded context and transparent source references.
- Build hybrid retrieval where appropriate (keyword + semantic/vector + metadata filters); do not require vector infrastructure until deployment capabilities are confirmed.
- Handle incremental updates, stale embeddings, deduplication, and memory conflict resolution.
- Support approved SOPs, lessons learned, and structured operational knowledge.

**Existing architecture assets to reconcile**
- The standalone context-retrieval.ts and shared-memory.ts prototypes depend on Supabase/Postgres/pgvector and are not part of the active SQLite/libSQL runtime.
- The current implementation deliberately uses bounded local keyword retrieval until deployment vector capabilities and credentials are confirmed.
- Team-shared and project-scoped memory remain separate future scopes; this batch persists private per-agent memories only.

**Implemented in this batch**
- Migration 0009_memory_governance.sql adds source/sourceRef, private visibility, tags, content hash, expiry, soft-delete, updatedAt, and memory_revisions_v2.
- Add scoped POST/PATCH/DELETE/detail APIs; agent sessions can only access their own memory, while owner/system can select another agent.
- Add importance validation, content/tag bounds, source references, expiry handling, duplicate detection for active unexpired content, audit-log writes, revision snapshots, and soft deletion.
- Filter deleted/expired memories from normal reads and retrieval; update lastAccessedAt when memories are selected.
- Add bounded retrieval (80 candidates, max 8 results) using keyword overlap, importance, and recency; include source metadata in context.
- Integrate private memory into direct chat, group discussions, and autonomous ticks. Retrieved memory is explicitly treated as untrusted reference data, not instructions.
- Add the /memories workspace for creating, correcting, reviewing, and hiding private memories.

**Acceptance evidence (deferred)**
- Retrieval is scoped, relevant, attributable, and permission-aware.
- Corrections create revision history; soft deletion removes memories from future retrieval without destroying the audit trail.
- Memory failures degrade safely and do not block basic chat/task operations.
- Shared/team/project memory, semantic/vector retrieval, and conflict-resolution UI are not claimed complete.

**Current status:** IMPLEMENTED (private memory CRUD, provenance, revisions, expiry, soft deletion, deduplication checks, bounded retrieval, and chat/autonomous integration implemented; shared scopes and semantic retrieval remain deferred; validation deferred).
---

### Stage 7 — Runtime, orchestration, and execution engine

**Objective:** Make agents execute work predictably, react to events, coordinate safely, and recover from failures.

**Scope**
- Define explicit agent lifecycle and runtime state transitions.
- Connect event producers to a controlled worker/queue with backpressure, bounded concurrency, and resource limits.
- Support idempotency, deduplication, retry policies, timeout/cancellation, dead-letter handling, and execution leases.
- Ensure a single logical task/event cannot trigger duplicate LLM actions across workers or server instances.
- Replace client-driven polling where appropriate with server-side orchestration; retain scheduled ticks only where they are intentional business behavior and use a reliable scheduler.
- Separate reactive triggers (new task, inbox item, approval, handoff) from periodic maintenance/schedule triggers.
- Make runtime initialization safe for Next.js server lifecycle and deployment topology; avoid starting duplicate schedulers during hot reload or multi-instance deployment.
- Integrate the handoff protocol, capability broker, and execution audit without granting agents implicit authority.
- Keep external actions behind explicit capabilities and approval gates.

**Known findings to resolve**
- The previous EventBus delivered only in process memory; a restart could lose events.
- Multiple app instances could independently start four-minute schedulers and duplicate work.
- Task, inbox, approval, and proposal mutations did not consistently enqueue durable runtime work.
- The runtime lacked leases, retry/backoff, dead-letter visibility, and operator retry controls.
- Serverless deployments need an external scheduling/worker path instead of relying on process timers.

**Implemented in this batch**
- Add migration 0010_durable_runtime_events.sql and the runtime_events_v2 outbox/queue table with status, attempts, availability, lease, dedupe, error, and completion fields.
- Replace in-memory event emission as the source of truth with durable enqueueing and dedupe keys.
- Add atomic claim transactions, 120-second execution leases, bounded batches of five, retry backoff, five-attempt dead-letter handling, and idempotent activity event IDs.
- Enqueue task-created/task-updated/task-completed events in the same transaction as task changes; helper-created tasks also use the outbox.
- Enqueue inbox, approval, and proposal lifecycle events transactionally with their source records.
- Guard runtime initialization and signal handlers across module reloads; unsubscribe handlers on shutdown.
- Add owner/system queue inspection and audited dead-letter retry endpoints.
- Add one-shot worker endpoint and timing-safe external runtime token support; configurable internal/external scheduler and worker modes.
- Keep the four-minute schedule as an intentional business trigger, but persist it as a deduplicated schedule_tick event rather than executing directly from the timer.

**Acceptance evidence (deferred)**
- A claimed event is leased to one worker at a time; expired leases become eligible for retry.
- Handler side effects use deterministic IDs/on-conflict behavior to avoid duplicate notifications on replay.
- Queue failures back off and eventually move to dead-letter state; owner/system can inspect and retry them.
- External deployments can disable internal timers and use authenticated cron calls to enqueue ticks and process queue batches.
- Exactly-once external side effects are not claimed; handlers must remain idempotent and external adapters need their own idempotency keys.

**Current status:** IMPLEMENTED (durable outbox/queue, atomic event producers, bounded leased processing, retries/dead-letter, idempotent handlers, runtime lifecycle guards, and external worker controls implemented; deployment-specific configuration and final validation deferred).
---

### Stage 8 — Permissions, approvals, capabilities, and governance

**Objective:** Enforce least privilege and human oversight across every action and integration.

**Scope**
- Complete a route-by-route and action-by-action permission matrix.
- Apply authorization to read, create, assign, mutate, approve, execute, and external communication operations.
- Separate identity from authority; legacy identity mapping must not grant extra privileges.
- Implement approval policies for risky actions, external effects, irreversible changes, and sensitive data access.
- Connect capability manifests/grants to the actual runtime; default deny and scope grants by agent, task, resource, and duration.
- Add tamper-evident audit trails for permission changes, approvals, handoffs, tool execution, and external bridge operations.
- Protect secrets, logs, environment data, file access, and network access; enforce SSRF/path traversal/resource controls at the broker boundary.
- Ensure owner override is explicit, auditable, and not accidentally inherited by agents.

**Existing architecture assets to reconcile**
- `src/lib/auth/` permission/session/identity/bridge modules.
- `capability-sandbox.ts`, `handoff-protocol.ts`, `distributed-coordination.ts`, and quality-gate code.
- Existing approval and bridge-job APIs.

**Acceptance evidence (deferred)**
- Permission matrix is enforced consistently at UI and API boundaries (server enforcement is authoritative).
- Unauthorized actions are denied and audited.
- Risky external actions cannot bypass approval/capability gates.

**Current status:** `IMPLEMENTED — AUTHORIZATION AND SCOPED CAPABILITY CORE` (adds persistent owner-login rate limiting, fresh permission enforcement, strict window ownership, owner-only capability grant issuance/list/revocation UI and APIs, exact order-resource scopes, expiry/use limits, atomic single-grant consumption, and audit records. Autonomous ERP injection and external maintenance analysis now require explicit grants; ERP grant consumption, bridge-job insertion, order transition, and queue audit share one transaction. Remaining: full route/action permission matrix, task-scoped grants for task-native actions, durable bridge result-handler recovery, tamper-evident audit, and broker-level SSRF/path/resource controls; validation deferred).

---

### Stage 9 — UI/UX, navigation, responsive behavior, and accessibility

**Objective:** Make all core workflows coherent, predictable, and usable across screen sizes.

**Scope**
- Fix Sidebar, top bar, navigation, overlays, dropdowns, dialogs, and stacking contexts.
- Resolve menu/content overlap by tracing overflow, stacking contexts, fixed/sticky positioning, portals, and pointer events; do not apply arbitrary z-index escalation.
- Ensure the main Sidebar is present where intended and does not consume or obscure the workspace.
- Fix narrow layouts, especially chat composer/input/send controls, window resizing, and docked panels.
- Standardize loading, empty, error, offline, and permission-denied states.
- Complete light/dark themes using semantic tokens and consistent component behavior.
- Ensure all interactive controls have keyboard support, visible focus, labels, and appropriate touch targets.
- Avoid hidden hover-only actions for touch devices.
- Keep employee windows, chat, task board, and office scene behavior consistent.

**Known findings to resolve**
- Sidebar visibility was affected by conflicting `hidden sm:block` and inline `display:flex` rules; the inline override is removed for the closed mobile state, and an explicit mobile drawer trigger/overlay/escape dismissal is now implemented.
- The ChatDock width always subtracted 266px for the desktop Sidebar, even when the Sidebar is absent on mobile; width is now viewport-bounded on mobile and reserves sidebar space only at larger breakpoints.
- Docked composer controls lacked a minimum-width contract; the textarea now has `min-w-0`, full available width, and a non-shrinking touch-sized send control.
- The full-page chat composer already switches to a vertical layout on narrow screens; responsive browser verification is still required.
- The reported menu/content overlap has not yet been traced to a confirmed stacking-context/portal root cause. No arbitrary z-index escalation was applied.
- Office window Registry integration and the complete touch/keyboard interaction audit remain open.

**Implemented in this batch**
- Add a mobile navigation trigger in TopBar and a dismissible Sidebar drawer with backdrop, dialog semantics, close-on-navigation, and Escape handling.
- Correct the Sidebar's inline display override so the closed drawer is hidden below the desktop breakpoint while remaining visible on desktop.
- Correct ChatDock width calculations so mobile no longer loses 266px of usable width to a Sidebar that is not present.
- Prevent dock composer textarea/button flex shrink and provide a usable minimum touch target.

**Acceptance evidence (deferred)**
- Critical workflows are usable at 375, 768, 1024, and 1440 px widths.
- No blocking overlay, clipped content, inaccessible primary action, or broken keyboard flow.
- Theme changes preserve contrast and component state.

**Current status:** `IMPLEMENTED — RESPONSIVE BASELINE PARTIAL` (mobile Sidebar drawer/visibility with focus trap, Escape dismissal, background scroll lock, focus restoration, ChatDock viewport width, and dock composer sizing corrected at source level; menu/content overlap root cause, broader overlay/stacking audit, Window Registry integration, theme consistency, full keyboard/touch coverage, and 375/768/1024/1440 browser validation remain open).

---

### Stage 10 — Performance, observability, integrations, and final release

**Objective:** Operate and maintain MY TEAM as a reliable system, then validate and release the complete roadmap.

**Scope**
- Build real activity and performance dashboards: task throughput, cycle time, completion rate, agent workload, stalled work, errors, model usage, token/cost, and queue health.
- Add structured logs, correlation IDs, traces, health/readiness checks, and actionable alerts.
- Define performance budgets for API latency, chat response, retrieval, rendering, and background jobs.
- Review database indexes, query patterns, pagination, caching, connection lifecycle, and memory/resource usage.
- Harden and document ElArabyDev bridge, maintenance-app bridge, and other external integration contracts; include retries, authentication, replay protection, idempotency, and failure recovery.
- Document deployment configuration, secrets, backup/restore, migrations, incident recovery, and operator runbooks.
- Complete cross-system integration review and remove obsolete adapters only after evidence supports removal.
- Run the deferred validation campaign across all ten stages, fix failures, and repeat affected regression suites.
- Obtain explicit owner approval before merging/releasing to `main`.

**Acceptance evidence (deferred)**
- Dashboards reflect persisted operational data, not placeholders or inferred status.
- Monitoring identifies stalled workers, failed integrations, and abnormal cost/usage.
- Backup/restore and migration/rollback procedures are exercised.
- Full integration, security, regression, responsive UI, and data migration validation passes.
- Owner approves release; only then may merge/release proceed.

**Current status:** `IMPLEMENTED — OPERATIONS AND SELECTED API LATENCY` (persisted operational dashboard, live health/workforce status, request correlation IDs, and persisted method+route p50/p95/status/error metrics for selected task, chat, message, runtime-worker, and bridge routes implemented; full API coverage, retrieval/render instrumentation, alerting, performance budgets, bridge reliability runbooks, backup/restore, and final release validation remain open).

---

## 3. Cross-stage issue register

These findings remain open until explicitly mapped to an implementation item and resolved. They must not disappear merely because a stage's headline feature is implemented.

| ID | Finding / risk | Primary stage | Tracking note |
|---|---|---:|---|
| F-001 | Legacy `DATABASE_PATH` and canonical `DATABASE_URL` may refer to different DB files | 1, 2 | Source/target migration design required |
| F-002 | Legacy agent records were not copied to `agents_v2` in the initial P1 migration | 1 | Recovery code exists; mapping/source needs review |
| F-003 | Desk coordinates and default positions may be missing or overlap | 1, 3 | Preserve coordinates; define collision strategy |
| F-004 | `/api/state` returned unresolved async state | 1 | Await fix exists on recovery branch |
| F-005 | P0 auth/permission implementation lacks independent final validation | 1, 8 | Validation deferred |
| F-006 | Activity producers/consumers may still target different tables | 2, 7, 10 | Trace every producer and reader |
| F-007 | Task API lacks complete operational UI/lifecycle | 4 | API foundation exists; UI outstanding |
| F-008 | Assignee identity must be canonical and validated | 3, 4, 8 | POST/PATCH checks added; UI integration outstanding |
| F-009 | Office scene does not use the audited OfficeMap path; drag movement absent | 3 | Implement in active scene |
| F-010 | Employee windows still use legacy preferences API | 2, 3, 9 | Connect registry end-to-end |
| F-011 | `/api/chat` deprecation may strand legacy callers | 5 | Inventory all consumers first |
| F-012 | Runtime remains partly timer-driven and in-memory | 7 | Decide durability/deployment topology |
| F-013 | Runtime worker concurrency and duplicate execution risk | 7 | Idempotency/leases/backpressure |
| F-014 | Sidebar/menu stacking and responsive chat defects | 9 | Browser reproduction in final validation |
| F-015 | Context retrieval, handoff, and capability systems are not fully integrated | 6, 7, 8 | Reconcile blueprint assets with runtime |
| F-016 | Monitoring may show mock/derived state rather than persisted metrics | 10 | Metrics provenance required |
| F-017 | ElArabyDev and maintenance bridge contracts need end-to-end hardening | 8, 10 | Preserve existing integration boundaries |
| F-018 | Unknown legacy role codes previously fell back to `ops_manager`, potentially granting excess permissions | 1, 8 | Added explicit role aliases and zero-permission `custom_agent` fallback; final security validation deferred |
| F-019 | Initial migration copied legacy activity rows before canonical agent identities were guaranteed and assumed source/target shared a DB | 1, 2 | Legacy copy moved to the dual-client migration step after workforce copy |
| F-020 | Window upsert targeted a non-existent composite unique key and could reset creation timestamps | 2, 3 | Upsert now checks ownership against the primary key and preserves `created_at` |
| F-021 | Bridge job list/claim API handlers returned unresolved Promises | 2, 7 | Awaited query results and claim result |
| F-022 | Bridge claim and window PATCH/DELETE checked `.changes`, not the libSQL/Drizzle returned rows | 2, 7, 9 | Switched mutation detection to `RETURNING` results |
| F-023 | `discussion_messages_v2` runtime schema had `role` and `seq` columns missing from initial SQL migration | 2, 5 | Added migration `0005_discussion_message_contract.sql` |
| F-024 | Owner login used the predictable default password `sultan` and direct string comparison | 1, 8 | Removed fallback credential, added timing-safe comparison and production secret configuration guard |
| F-025 | Human chat messages used synthetic `saif-user` agent IDs despite a mandatory agent foreign key | 2, 5 | Added nullable actor identity, explicit role, and a forward rebuild migration preserving historical rows |
| F-026 | Discussion APIs exposed all threads/messages to any session with generic state-read permission | 5, 8 | Lists, reads, and writes are scoped to owner/system or actual discussion participants |
| F-027 | Channel message and agent-memory reads lacked consistent participant/private-memory isolation | 5, 6, 8 | Added channel membership and per-agent memory scope enforcement |
| F-028 | Office map had no pointer drag/drop and rendered desk positions from array indexes rather than persisted coordinates | 3 | Added pointer drag/drop, persisted desk coordinate updates, collision checks, and aligned grid coordinates |
| F-029 | `/` and `/office` rendered divergent office experiences with different employee interaction capabilities | 3, 9 | Both routes now reuse the canonical interactive office page |
| F-030 | Sidebar name-based ID normalization could turn canonical database IDs into legacy profile slugs | 1, 3 | Profile navigation now preserves the ID returned by the canonical agents API |
| F-031 | Agent office windows could only be reordered with buttons; no direct drag interaction existed | 3, 9 | Added drag-and-drop reordering while retaining arrow controls and persistence |
| F-032 | Task APIs existed without an operational task UI, so assignment was not usable from the product | 4 | Added `/tasks` workspace with create, assign, status, evidence, next-action, and archive actions |
| F-033 | Task status changes lacked a shared lifecycle and allowed arbitrary values/transitions | 4 | Added canonical statuses, transition rules, legacy status/priority normalization, and migration `0007` |
| F-034 | Task deletion could remove operational history instead of archiving it | 4, 10 | DELETE now performs soft archival and records an activity event |
| F-035 | Task reads/updates did not consistently scope agents to assigned/created work | 4, 8 | Agent reads and updates are limited to their own tasks; managers/owner retain team scope |
| F-036 | Task create/assign/status operations did not consistently produce unified activity events | 2, 4, 10 | Task mutations now write activity events transactionally with the task change |
| F-037 | Team chat posted through the direct-agent endpoint and could place team messages in a private thread | 5 | Team sends now use the canonical channel-message endpoint and persist to the team channel |
| F-038 | Agent sessions with discussion permission could write into another agent's direct conversation | 5, 8 | Direct-chat writes now require the authenticated agent to match the target agent |
| F-039 | Channel/discussion history lacked stable sequence allocation and consistent cross-session refresh | 5 | Added channel sequence migration, transactional message sequencing, chronological reads, and bounded refresh polling |
| F-040 | Memory API was read-only and the schema lacked provenance, expiry, revision, and deletion semantics | 6 | Added memory governance migration, scoped CRUD, audit records, revision snapshots, expiry, and soft deletion |
| F-041 | Standalone Supabase/pgvector retrieval prototypes were not integrated with the active libSQL runtime | 6 | Added bounded local keyword retrieval; vector/hybrid retrieval remains deferred until deployment capabilities are verified |
| F-042 | Retrieved memory content could be interpreted as executable prompt instructions | 6, 8 | Memory context is labeled untrusted reference data in direct chat, group discussions, and autonomous ticks |
| F-043 | Memory duplicates and expired/deleted records could pollute future retrieval | 6 | Added active-content deduplication checks and filters for expiry/soft deletion |
| F-044 | Autonomous EventBus was process-memory-only and lost queued work on restart | 7 | Added persistent runtime_events_v2 outbox/queue and restart-safe lease recovery |
| F-045 | Multi-instance schedulers and worker initialization could duplicate autonomous execution | 7 | Added deduplicated schedule ticks, global initialization guards, bounded atomic claims, and leases |
| F-046 | Task/inbox/approval/proposal mutations were not consistently connected to runtime handlers | 4, 7 | Added transactional outbox events for those source mutations |
| F-047 | Runtime failures had no retry/backoff/dead-letter inspection or operator retry path | 7, 10 | Added bounded retry policy, dead-letter state, owner/system inspection, and audited retry endpoint |
| F-048 | Runtime timers were not configurable for serverless deployment topology | 7 | Added external scheduler/worker modes, one-shot endpoint, and timing-safe runtime token |

Add new findings here as soon as they are discovered. Every new finding must have an owner stage and a resolution note before final sign-off.

---

## 4. Delivery sequence and dependency map

```text
Stage 1: Foundation / Security / Identity / Data Recovery
   |
   v
Stage 2: Canonical Architecture / DB / Activity / API Contracts
   |
   +----------+-------------+--------------+
   |          |             |              |
   v          v             v              v
Stage 3     Stage 4       Stage 5        Stage 6
Workforce   Tasks         Chat           Memory / Knowledge
   |          |             |              |
   +----------+-------------+--------------+
                         |
                         v
                  Stage 7: Runtime / Orchestration
                         |
                         v
                  Stage 8: Governance / Capabilities
                         |
                         v
                  Stage 9: UI/UX integration and polish
                         |
                         v
                  Stage 10: Observability, integrations,
                            final validation and release
```

UI work may be developed alongside the related feature once its API/data contract is stable. The dependency map is a safety order, not a requirement to postpone all UI work until Stage 9.

---

## 5. Deferred final validation campaign

No broad test execution or stage approval is required during the current implementation push. The following campaign is reserved for after all ten stages have reached `DEFERRED VALIDATION`.

1. **Data and migration:** isolated copy of real-like legacy DB; local same-file and separate-file source/target paths; remote libSQL auth; explicit missing-source failure; backup/restore; source-key reconciliation; alias ID mapping and FK preservation; repeat migration; rollback; and no legacy data loss.
2. **Security:** unauthenticated/unauthorized route matrix, owner boundaries, agent permissions, bridge token, session tampering, capability denial, audit integrity.
3. **Workforce and office:** directory consistency, all agents visible, movement, desk assignment, window persistence, reload and multi-tab behavior.
4. **Tasks:** CRUD, assignment, reassignment, invalid assignees, non-manager cross-agent assignment rejection, lifecycle transitions, archive outbox event, previous/new assignee notifications, task-history permission scope, evidence, and activity history.
5. **Communication:** direct/group chat, routing, concurrent first-message thread creation, dock/full chat sync, message ordering, retries, duplicate-send protection, and repository-wide legacy API caller audit.
6. **Memory and retrieval:** agent isolation, shared scopes, provenance, correction, stale context, retrieval failures, permission filtering.
7. **Runtime:** event delivery, idempotency, retries, cancellation, concurrency limits, restart recovery, duplicate scheduler/worker prevention.
8. **Governance:** approval gates, external action boundaries, capability grant scope/expiry/use limits, atomic ERP grant+job+order transaction rollback, duplicate bridge-result rejection, secret/log redaction, SSRF/path traversal protections.
9. **UI/UX:** responsive browser review at 375/768/1024/1440 px, keyboard/touch interactions, overlays, themes, loading/error/empty states.
10. **Operations and integrations:** request metric persistence/retention, route normalization, p50/p95 and 5xx calculations, health checks, bridge contract and result-handler failures, backup/restore runbook, performance and cost budgets.

Each failure returns to its originating stage, is fixed in a focused change, and is revalidated with relevant regression coverage. Passing a build alone is not acceptance.

---

## 6. Current branch and change tracking

| Item | Current state |
|---|---|
| `main` | Protected; roadmap-only commit `ddf1d7ca429bd82f6d97a81c9ac0a64ede7aa2db` was unintentionally written during a progress update; no application code was changed there. Owner decision is required before any revert or further main-branch action |
| PR #4–#7 | Draft/open; Stages 1–4 implementation branches, unmerged |
| PR #8 | Draft/open; earlier Stage 5 implementation branch, unmerged |
| PR #9–#10 | Draft/open; earlier Stage 6–7 implementation lineage, unmerged |
| PR #13–#18 | Draft/open; parallel Stage 5–7 refinement branches, unmerged; review branch ancestry before selecting a single integration chain |
| PR #19 | Draft/open; Stage 8 authorization hardening, based on `fix/stage-7-runtime-reliability`; unmerged |
| PR #21 | Draft/open; Stage 9 responsive navigation/chat-dock corrections, based on `fix/stage-8-capability-governance`; unmerged |
| PR #23 | Draft/open; Stage 10 observability baseline, based on `fix/stage-9-ui-ux`; unmerged |
| PR #24 | Draft/open; Stage 8 scoped capability grants and external-action gates, based on `fix/stage-10-observability-release`; unmerged |
| PR #25 | Draft/open; Stage 10 request metrics and selected-route latency instrumentation, based on `fix/stage-8-capability-grants`; unmerged |
| PR #27 | Draft/open; Stage 1 source/target DB authentication and canonical legacy identity recovery, based on `fix/stage-10-request-metrics`; unmerged |
| Stage 3–8 implementation | Source-level implementation batches exist; acceptance and runtime validation remain deferred |
| Tests and stage approvals | Deferred until all ten stages are implemented |

Update this section when branches/PRs change. Never mark a PR merged unless GitHub confirms it.

---

## 7. Change log

- **2026-12-05:** Created this master roadmap to consolidate the existing P0 inventory, P1 specification, architecture blueprint, forensic findings, user-reported defects, and the ten-stage delivery commitment. This document does not claim that any stage has passed validation.
- **2026-12-05:** Stage 1 implementation batch: separated legacy SQLite source reads from canonical `DATABASE_URL` writes; made the copy resumable and non-destructive; normalized legacy role aliases; changed unknown-role resolution to zero permissions; added local target backups, remote-backup acknowledgement, and a production migration opt-in. No migrations or tests were run.
- **2026-12-05:** Stage 2 implementation batch: expanded migration copy coverage to canonical workforce, desks, discussions, discussion messages, proposals, window preferences, windows, and both activity streams; aligned discussion-message SQL schema; fixed invalid window conflict targets and ownership-safe upserts; made bridge claims atomic with `RETURNING`; awaited bridge API reads/claims. Validation remains deferred.
- **2026-12-05:** Additional security correction: removed the hardcoded owner login password, introduced timing-safe password comparison, and required a strong explicit session secret in Production. Validation remains deferred.
- **2026-12-05:** Chat/data-scope correction: made discussion actor identity nullable for human messages; migrated synthetic owner IDs; updated direct chat and discussion message routes/UI to use explicit roles; prevented cross-thread discussion reads/writes; scoped private channel reads to participants and private memory reads to the owning agent. Validation remains deferred.
- **2026-12-05:** Stage 4 implementation batch: separated `CAN_CREATE_TASKS` from global management (now based on agent-management authority), restricted non-manager task creation to self-assignment, scoped archive operations through the same task actor resolver used by GET/PATCH, exposed `canCreateTasks` independently in the API, and aligned `/tasks` create/archive/status controls with those permissions and allowed transitions. No tests were run.
- **2026-12-05:** Stage 3 implementation batch: enabled pointer drag/drop of employees between office zones; desk drops now persist x/y, validate bounds, and reject collisions; aligned the office grid and recovery/new-hire coordinates; made agent+desk+activity creation transactional; added drag ordering for per-agent windows; preserved canonical IDs in profile navigation; unified `/` and `/office` on the same office experience. Browser validation remains deferred.
- **2026-12-05:** Stage 4 implementation batch: added canonical task statuses and transition rules; normalized legacy statuses/priorities in migration and copy; added task CRUD with scoped agent access, assignee validation, atomic activity events, soft archive, and `/tasks` UI for create/assign/status/evidence/next action. Validation remains deferred.
- **2026-12-05:** Stage 4 hardening batch: centralized the UI transition list on the shared lifecycle registry; restricted task creation to `INBOX` or valid `ASSIGNED` starts; added server-side title length validation and normalized priority persistence; hid cross-agent assignment controls from non-managers; guarded task updates with status + `updatedAt` optimistic concurrency checks so stale writes return HTTP 409. Source review only; no tests were run.
- **2026-12-05:** Stage 5 communication batch: routed team-channel sends to `POST /api/messages` instead of the direct-agent chat route; added channel-message sequence migration `0008`; made direct-chat writes agent-target scoped; added transactionally allocated sequence numbers and activity events for direct/group messages; ordered history reads by persisted sequence; added bounded refresh polling for active full-page and dock conversations. No tests or migrations were run.
- **2026-12-05:** Stage 6 memory governance batch (PR #15/#16): added provenance, revisions, expiry, soft deletion, duplicate checks, bounded lexical retrieval, and scoped memory context integration. Automatic extraction, permanent forget/retention cleanup, semantic search, and canonical project ACL remain open.
- **2026-12-05:** Stage 7 runtime reliability batch (PR #17): added durable event outbox, transactional producers, leased claims, bounded retries/dead-letter, replay-safe handlers, lifecycle guards, and external worker controls. Deployment-specific supervision and final validation remain open.
- **2026-12-05:** Stage 8 governance batch (PR #19): added persistent owner-login rate limiting and fresh permission checks for sensitive operations; full capability grants, approval policies, route/action audit, and broker security remain open.
- **2026-12-05:** Stage 9 responsive UI batch (PR #21, `fix/stage-9-ui-ux`): added mobile Sidebar drawer/escape dismissal, corrected mobile ChatDock width, and stabilized dock composer sizing. Menu overlap root cause, broader responsive/accessibility/theme audit, and browser validation remain open.
- **2026-12-05:** Stage 10 observability batch (PR #23, `fix/stage-10-observability-release`): replaced the analytics placeholder with manager-scoped persisted aggregates for workforce, task lifecycle, activity, runtime queue, bridge jobs, model usage/tokens/cost; replaced fake StatusBar metrics with live agent counts and database readiness; reduced the public health response to non-sensitive readiness data; added validated request correlation IDs. Latency metrics, alerting, performance budgets, bridge hardening, runbooks, and final validation remain open.
- **2026-12-05:** Stage 8 capability follow-up (PR #24, `fix/stage-8-capability-grants`): added migration `0012_capability_grants`, owner-only grant issuance/revocation UI and APIs, exact order resource scopes, maximum-use and expiry enforcement, atomic single-grant consumption and audit records. Autonomous ERP injection and maintenance webhook forwarding now require explicit grants; ERP still requires an approved order. Task-scoped grants are not enabled until a task-to-order contract exists. ERP grant consumption and job creation now share a transaction; maintenance webhook grant consumption remains separate from the external network operation. Migration execution and validation remain deferred.
- **2026-12-05:** Stage 10 latency instrumentation follow-up (PR #25, `fix/stage-10-request-metrics`): added migration `0013_request_metrics`, a reusable route wrapper that persists method/normalized route/status/duration/correlation ID and returns `Server-Timing`; instrumented selected chat, task, messages, workforce, runtime worker, and bridge endpoints; added method+route p50/p95/error-rate reporting to the analytics page; added best-effort 30-day metric pruning throttled to six hours per instance; hardened bridge result callbacks to accept a result only from a claimed job and reject replay. Full route coverage, serverless scheduled retention, retrieval/render metrics, durable recovery after result-handler failure, and validation remain open.
- **2026-12-05:** Stage 9 accessibility follow-up (PR #25 branch): mobile Sidebar drawer now traps keyboard focus, locks background scrolling, closes on Escape/desktop resize/navigation, and restores prior focus on close. Visual menu-overlap root cause remains unverified.
- **2026-12-05:** Stage 1 recovery hardening (PR #27, `fix/stage-1-legacy-db-source`): added remote libSQL auth-token support, dotenv loading for migration scripts, fail-closed source-path validation, shared canonical agent alias mapping, pre-insert normalization of agent references in recovered records, duplicate alias filtering without deleting old rows, bounds/collision-aware desk allocation, and source-to-target primary-key reconciliation with a production fail-closed condition. No migration or data copy was executed; model registry, journal semantics, content-level reconciliation, and backup/restore validation remain open.
- **2026-12-05:** Stage 2 service-boundary follow-up (PR #27 branch): centralized activity reads in `listActivityEvents`, applied a shared 1–200 limit and stable ordering, and moved both activity API endpoints onto the same repository helper while preserving their existing response shapes.
- **2026-12-05:** Stage 4 task lifecycle follow-up (PR #27 branch): fixed an un-awaited manager permission check in task creation; made archive enqueue a deduplicated runtime event in the same transaction as task/activity updates; correlated task activity rows; added a scoped task-history API and expandable UI; and notified both previous and new assignees after assignment changes.
- **2026-12-05:** Stage 8/7 atomicity follow-up (PR #25 branch): moved autonomous ERP grant consumption, bridge-job creation, order status transition, and queue audit into one database transaction. A failed transaction now rolls back the grant usage as well as the job/order writes; the team notification is best-effort after commit.
