# MY TEAM — Master Engineering Roadmap

> **Document type:** Master execution plan and single progress register  
> **Status:** Active — implementation in progress; validation and stage sign-off intentionally deferred  
> **Working branch:** `fix/p1-runtime-data-recovery` and focused child branches  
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
- The current copy script appears to read legacy tables from the canonical `DATABASE_URL` connection; that may miss legacy data if `DATABASE_PATH` points to another SQLite file.
- The initial recovery work added agent/desk copying and a color migration, but it originally used the canonical client to read legacy tables; the new dual-client path separates read-only `DATABASE_PATH` from write-only `DATABASE_URL`.
- Legacy role aliases were not all normalized, and unknown role codes previously defaulted to `ops_manager`, which could grant unintended permissions. Unknown roles now resolve to a zero-permission `custom_agent` until explicitly mapped.
- Migration execution previously had no explicit production guard or automatic local-file backup; safeguards are now added, with remote targets requiring an acknowledged provider-side backup.
- Agent visibility failures were reported after P1 changes.

**Acceptance evidence (deferred to final validation)**
- All protected routes enforce the intended permissions and reject unauthenticated/unauthorized requests.
- Every expected legacy agent is represented exactly once in canonical data, with stable identity and desk coordinates.
- State, agent directory, and office data APIs agree on the same canonical workforce.
- Migration is repeatable/idempotent, preserves legacy records, and has a tested rollback path.

**Current status:** `ANALYSIS` / `IMPLEMENTED` (partial; not accepted).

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
- P1 reports a canonical Drizzle/libSQL layer and compatibility helpers, but the migration/copy path is not yet proven safe for separate legacy and canonical database files.
- P1 added new tables and migrations; schema/migration alignment and the migration journal need source review.
- `discussion_messages_v2` Drizzle schema included `role` and `seq` while the initial SQL migration did not; migration `0005` now adds both columns.
- Human chat messages were written with synthetic `agent_id='saif-user'` despite the agent foreign key; migration `0006` makes the actor nullable and converts old synthetic IDs to role-based human actors.
- Discussion, private channel, and agent-memory read paths did not consistently enforce participant/owner scope; scope checks are now applied at the API boundary.
- Canonical and legacy activity history must be copied after canonical agents exist; migration `0001` no longer assumes the legacy activity table exists in the target database.
- Window upsert code targeted `(id, user_id)` even though only `id` is unique; bridge/window mutation handlers also relied on a better-sqlite3-style `changes` result instead of libSQL `RETURNING` rows.
- Some bridge job API handlers returned unresolved promises instead of awaited data.
- Historical P1 acceptance criteria mention deleting `agent_activities_v2`; do not drop it until data has been reconciled and no consumers remain.

**Acceptance evidence (deferred)**
- No production code path writes to a competing database or activity store.
- All data models and migrations agree; old data is accounted for.
- All API callers use canonical contracts; compatibility shims are explicitly documented and have removal criteria.

**Current status:** `IMPLEMENTED` (migration and API contract corrections are in this batch; service-boundary and consumer reconciliation remains; validation deferred).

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
- `/office` renders `OfficeScene.tsx`; the audited `OfficeMap.tsx` is not the active scene path.
- The inspected office map had zone callbacks but no drag handlers.
- Employee window controls used the per-agent preferences API and only supported arrow-based ordering; drag reordering is now available while preserving the existing persisted preferences contract.
- Sidebar profile links used name-based remapping that could replace canonical database IDs with legacy slugs; links now preserve the API's actual agent ID.
- The user reported: all employees disappeared; movement inside the office did not work as expected; assignment failed.

**Acceptance evidence (deferred)**
- Every canonical agent appears consistently in office, sidebar, directory, and assignee controls.
- Drag/move, zone change, desk assignment, and window arrangement persist across reload and sessions as designed.
- No overlap, clipping, inaccessible controls, or stale employee identity.

**Current status:** `IMPLEMENTED` (canonical directory links, office drag/drop, persisted desk positioning, collision handling, and window drag ordering implemented; full reload/responsive validation deferred).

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
- There was no complete task UI in the audited implementation; `/tasks` now provides creation, assignment, status, evidence, next-action, and archive controls.
- The earlier P1 spec and the current task API needed one agreed status/permission contract; lifecycle transitions, actor scope, normalized statuses/priorities, and activity events are now defined.

**Acceptance evidence (deferred)**
- Owner and authorized agents can create, assign, update, review, complete, and reopen tasks within permitted transitions.
- Invalid/nonexistent assignees are rejected; unassignment works intentionally.
- Every material task change is visible in activity history and has correct authorization.

**Current status:** `IMPLEMENTED` (task workspace, assignment validation, lifecycle transitions, scoped access, soft archive, evidence/next-action, and activity events are in place; validation deferred).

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
- `UnifiedChat.tsx` had a legacy `api.chat(...)` path plus fallback to the per-agent chat API.
- P1 returns 410 from `/api/chat`; the repository client now uses the canonical per-agent route or the dedicated team-channel route, and no active source caller remains on `/api/chat`.
- Team chat previously called the per-agent route with a `channelId` field the server ignored, so messages were written to a direct thread instead of the team channel; a persisted team-channel endpoint now handles both the human message and agent reply.
- Direct chat and team chat now use client idempotency keys, persisted message rows, explicit actor roles, and atomic assistant-message/activity writes.
- Group discussions now persist the initiating prompt and ordered agent replies; direct and group history use canonical actor roles.
- Dock and full chat synchronization had prior improvements but still need regression coverage at final validation.

**Acceptance evidence (deferred)**
- No accidental cross-agent or cross-channel history.
- Direct/group chat works from all entry points with consistent persisted history.
- No legacy caller receives a broken 410 response; all routing and handoffs are auditable.

**Current status:** `IMPLEMENTED` (human actor schema and chat persistence/rendering corrections are in place; full chat regression and cross-entry-point validation deferred).

---

### Stage 6 — Agent memory, knowledge, and context retrieval

**Objective:** Give each agent useful, persistent, traceable context while enforcing isolation and controlled sharing.

**Scope**
- Define separate scopes for agent-private memory, shared team memory, project knowledge, and conversation context.
- Implement memory CRUD, provenance/source, importance, freshness, retention, correction, and deletion/forgetting semantics.
- Ensure retrieval uses the correct agent/user/project scope and never leaks private memory across agents.
- Integrate retrieval into chat and autonomous execution with bounded context and transparent source references.
- Implement permission-aware lexical retrieval with importance/recency ranking and metadata filters; keep vector/semantic retrieval optional until a supported embedding provider and deployment budget are confirmed.
- Handle incremental updates, stale embeddings, deduplication, and memory conflict resolution.
- Support approved SOPs, lessons learned, and structured operational knowledge.

**Existing architecture assets to reconcile**
- Current memory schema and APIs.
- Root-level `context-retrieval.ts` and `shared-memory.ts` are legacy research artifacts tied to an external Supabase/Postgres path; they are not imported into the current libSQL runtime.
- Architecture blueprint requirements for optional hybrid search, incremental embedding updates, and access-controlled cross-session sharing.

**Acceptance evidence (deferred)**
- Retrieval is scoped, relevant, attributable, and permission-aware.
- Corrections update future behavior without silently rewriting historical evidence.
- Memory failures degrade safely and do not block basic chat/task operations.

**Current status:** `IMPLEMENTED` (private/team-shared/project scopes, provenance, retention, access audits, CRUD/soft archive, relevance retrieval, and direct/team/group chat context injection implemented; semantic/vector retrieval and final validation remain deferred).

---

### Stage 7 — Runtime, orchestration, and execution engine

**Objective:** Make agents execute work predictably, react to events, coordinate safely, and recover from failures.

**Scope**
- Define explicit agent lifecycle and runtime state transitions.
- Connect event producers to a controlled worker/queue with backpressure, bounded concurrency, and resource limits.
- Support idempotency, deduplication, retry policies, timeout/cancellation, dead-letter handling, and execution leases.
- Ensure a single logical task/event cannot trigger duplicate LLM actions across workers or server instances.
- Replace volatile in-memory event delivery with a durable database-backed job/event queue; use conditional claims, leases, bounded retries, backoff, dead-letter state, and idempotency keys.
- Execute assigned tasks through the queue, persist agent output as evidence, and hand off to REVIEW rather than marking work complete automatically.
- Separate reactive triggers (task assignment, inbox item, approval, proposal, bridge result) from intentional four-minute maintenance ticks.
- Make runtime initialization safe for Next.js Node instrumentation and multi-instance deployment with a process guard and a database-wide worker lease.
- Integrate the handoff protocol, capability broker, and execution audit without granting agents implicit authority.
- Keep external actions behind explicit capabilities and approval gates.

**Known findings to resolve**
- The in-memory EventBus was replaced by a durable job adapter; the four-minute maintenance scheduler remains process-local, while an authenticated request-driven worker endpoint now supports serverless/external scheduling.
- `executeAutonomousTick()` now enqueues idempotent jobs for eligible staff agents; it no longer performs parallel LLM execution inside the request.
- Next.js Node instrumentation owns process startup with a global guard; a database-wide lease serializes workers across instances.
- Event producers still commit business data before enqueueing events. A cursor-based reconciliation pass now reconstructs missing inbox, approval, proposal, and bridge events from durable business rows; task execution has its own assignment reconciliation.
- The runtime still does not provide a general capability broker or per-agent resource-budget ledger; those remain in Stage 8/10 scope.

**Acceptance evidence (deferred)**
- Events are processed once logically, with observable retries and no unbounded concurrency.
- Runtime survives restart/failure without losing or duplicating critical work.
- Agent actions obey permissions, capability grants, approval requirements, and execution budgets.

**Current status:** `IMPLEMENTED` (partial): durable queue, global and per-job leases with heartbeat, conditional claims/writes, idempotency, retries/backoff/dead-letter, assignment-version task execution to REVIEW, stale-job guards, event-source reconciliation cursors, queue APIs, and request-driven worker endpoint are implemented. General capability brokering/resource budgets, persistent-host supervision configuration, and final validation remain open.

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

**Current status:** `IMPLEMENTED` (owner login hardening and discussion/channel/memory authorization corrections are in place; full permission matrix and capability/runtime integration remain outstanding; validation deferred).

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
- Sidebar visibility and menu overlap were reported in prior visual reviews.
- The menu was observed overlapping content; source-only review did not isolate the actual stacking-context cause.
- Chat input/send controls were reported compressed in narrow view.
- Office scene and window registry were not fully connected.

**Acceptance evidence (deferred)**
- Critical workflows are usable at 375, 768, 1024, and 1440 px widths.
- No blocking overlay, clipped content, inaccessible primary action, or broken keyboard flow.
- Theme changes preserve contrast and component state.

**Current status:** `ANALYSIS` (partial visual fixes exist; known defects remain).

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

**Current status:** `NOT STARTED`.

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
| F-037 | Team chat sent messages to the per-agent discussion route while passing an ignored `channelId`, so the team stream was not persisted | 5 | Added `/api/messages/team`, persistent team messages, agent replies, and channel creation on demand |
| F-038 | Direct/team chat retries could duplicate human messages and model responses | 5, 7 | Added client message IDs, deterministic persisted message IDs, duplicate response lookup, and atomic reply/event writes |
| F-039 | Group discussions omitted the initiating prompt from message history and did not assign ordered sequence values | 5 | Persisted the prompt as a human/agent actor message and assigned ordered reply sequence values |
| F-040 | Memory model lacked private/shared/project scopes, provenance, retention, and access history | 6 | Added scoped schema fields, migration `0008`, source-aware copy, CRUD, soft archive, and audit metadata |
| F-041 | Agent chat did not retrieve persistent memory, and external memory prototypes targeted a different DB stack | 6, 7 | Added native libSQL lexical retrieval and prompt context for direct/team/group chat; external Supabase prototypes remain unused |
| F-042 | Memory retrieval needed to prevent cross-agent/private-memory leakage | 6, 8 | Enforced private owner, team-shared, and assigned-project visibility; added retrieval audit and untrusted-context guardrails |
| F-043 | No confirmed embedding provider exists for semantic/vector retrieval | 6, 10 | Deferred vector indexing; current retrieval uses lexical relevance, importance, recency, and metadata filters until provider is selected |
| F-044 | Runtime events were volatile and EventBus depended on in-memory delivery/timers | 7 | Replaced with database-backed `agent_jobs_v2` queue and durable event adapter |
| F-045 | Worker/scheduler could start more than once or compete across instances | 7 | Added process/global bootstrap guards and a database-wide worker lease |
| F-046 | Task assignment did not trigger actual agent execution | 4, 7 | Assignment/reopen now enqueues an idempotent job; worker creates evidence and hands task to REVIEW |
| F-047 | Runtime jobs lacked leases, bounded retries, backoff, dead-letter handling, and operator visibility | 7, 10 | Added job leases, retry/backoff/dead states, queue metrics API, scoped inspection, cancellation and retry controls |
| F-048 | Reassignment/reopen could cause stale or duplicate task execution | 7 | Added task `assignment_version` and validates the version before and after agent execution |
| F-049 | Inbox, approval, proposal, and ERP bridge lifecycle changes were not consistently entering runtime | 7 | Added durable event producers for these paths; event delivery is idempotent after enqueue |
| F-050 | Durable queue processing still depends on a continuously running Node process; serverless worker supervision is not configured | 7, 10 | Deployment-specific persistent worker or external scheduler remains an explicit release dependency |
| F-051 | Business writes and event-queue inserts are currently separate operations, so a process/database failure between them can leave a committed business change without its follow-up event | 7, 10 | Producers are durable after enqueue and errors are logged, but a transactional outbox/reconciliation pass is still required for atomic business-to-event handoff |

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

1. **Data and migration:** isolated copy of real-like legacy DB, backup/restore, source/target separation, row counts, ID preservation, repeat migration, rollback, and no legacy data loss.
2. **Security:** unauthenticated/unauthorized route matrix, owner boundaries, agent permissions, bridge token, session tampering, capability denial, audit integrity.
3. **Workforce and office:** directory consistency, all agents visible, movement, desk assignment, window persistence, reload and multi-tab behavior.
4. **Tasks:** CRUD, assignment, reassignment, invalid assignees, lifecycle transitions, evidence, permissions, activity history.
5. **Communication:** direct/group chat, routing, dock/full chat sync, message ordering, retries, duplicate-send protection, legacy API caller audit.
6. **Memory and retrieval:** agent isolation, shared scopes, provenance, correction, stale context, retrieval failures, permission filtering.
7. **Runtime:** event delivery, idempotency, retries, cancellation, concurrency limits, restart recovery, duplicate scheduler/worker prevention.
8. **Governance:** approval gates, external action boundaries, capability grants, secret/log redaction, SSRF/path traversal protections.
9. **UI/UX:** responsive browser review at 375/768/1024/1440 px, keyboard/touch interactions, overlays, themes, loading/error/empty states.
10. **Operations and integrations:** metrics accuracy, health checks, bridge contract failures, backup/restore runbook, performance and cost budgets.

Each failure returns to its originating stage, is fixed in a focused change, and is revalidated with relevant regression coverage. Passing a build alone is not acceptance.

---

## 6. Current branch and change tracking

| Item | Current state |
|---|---|
| `main` | Protected from this work; no merge performed |
| `fix/p1-architecture-unification` | P1 architecture branch |
| `fix/p1-runtime-data-recovery` | Current recovery branch |
| PR #3 | Draft/open; not merged |
| Agent/state recovery | Dual-client copy includes canonical and legacy workforce, desks, discussions, window preferences, and activity history; final validation deferred |
| Task assignee validation | API-level validation added; UI/lifecycle remains |
| Tests and stage approvals | Deferred until all ten stages are implemented |

Update this section when branches/PRs change. Never mark a PR merged unless GitHub confirms it.

---

## 7. Change log

- **2026-12-05:** Created this master roadmap to consolidate the existing P0 inventory, P1 specification, architecture blueprint, forensic findings, user-reported defects, and the ten-stage delivery commitment. This document does not claim that any stage has passed validation.
- **2026-12-05:** Stage 1 implementation batch: separated legacy SQLite source reads from canonical `DATABASE_URL` writes; made the copy resumable and non-destructive; normalized legacy role aliases; changed unknown-role resolution to zero permissions; added local target backups, remote-backup acknowledgement, and a production migration opt-in. No migrations or tests were run.
- **2026-12-05:** Stage 2 implementation batch: expanded migration copy coverage to canonical workforce, desks, discussions, discussion messages, proposals, window preferences, windows, and both activity streams; aligned discussion-message SQL schema; fixed invalid window conflict targets and ownership-safe upserts; made bridge claims atomic with `RETURNING`; awaited bridge API reads/claims. Validation remains deferred.
- **2026-12-05:** Additional security correction: removed the hardcoded owner login password, introduced timing-safe password comparison, and required a strong explicit session secret in Production. Validation remains deferred.
- **2026-12-05:** Chat/data-scope correction: made discussion actor identity nullable for human messages; migrated synthetic owner IDs; updated direct chat and discussion message routes/UI to use explicit roles; prevented cross-thread discussion reads/writes; scoped private channel reads to participants and private memory reads to the owning agent. Validation remains deferred.
- **2026-12-05:** Stage 3 implementation batch: enabled pointer drag/drop of employees between office zones; desk drops now persist x/y, validate bounds, and reject collisions; aligned the office grid and recovery/new-hire coordinates; made agent+desk+activity creation transactional; added drag ordering for per-agent windows; preserved canonical IDs in profile navigation; unified `/` and `/office` on the same office experience. Browser validation remains deferred.
- **2026-12-05:** Stage 4 implementation batch: added canonical task statuses and transition rules; normalized legacy statuses/priorities in migration and copy; added task CRUD with scoped agent access, assignee validation, atomic activity events, soft archive, and `/tasks` UI for create/assign/status/evidence/next action. Validation remains deferred.
- **2026-12-05:** Stage 5 implementation batch: added persisted team-channel messaging and agent replies; corrected direct-chat request contracts; added retry idempotency keys for direct/team sends; ensured assistant messages and activity events are written atomically; canonicalized agent targets; persisted the initiating group-discussion prompt and ordered participant replies; retained participant-scoped discussion/channel access. Validation remains deferred.
- **2026-12-05:** Stage 7 hardening batch: corrected global runtime-job visibility to require workforce-management authority; restored task self-assignment and scoped archive protections on the runtime branch; required assignees for executable task states; added per-job/global lease heartbeat and live-lease guards; protected task handoff/dead-letter updates with assignment-version conditions; added cursor-based event reconciliation for inbox, approvals, proposals, and ERP bridge jobs; added authenticated request-driven worker endpoint and runtime operations runbook. Also ported the boardroom title/create/list contract fix with migration `0011` and made discussion creation/messages atomic. No tests or migrations were run.
- **2026-12-05:** Stage 6 implementation batch: added private/team-shared/project memory scopes; source/provenance/tags/retention/status/access metadata; forward migration and canonical/legacy memory copying; permission-aware memory CRUD and soft archive APIs; a memory/knowledge UI; lexical relevance + importance + recency retrieval with audit metadata; and scoped memory context injection into direct, team, and group agent prompts. Memory context is explicitly marked untrusted and delimiter characters are neutralized. Vector retrieval remains optional pending an embedding provider. Validation remains deferred.
- **2026-12-05:** Stage 7 implementation batch: added `agent_jobs_v2` and runtime lease tables; durable event enqueue/claim/complete/retry/dead-letter operations; a database-wide worker lease and guarded Node bootstrap; assigned-task execution with assignment-version idempotency and stale-job rejection; evidence handoff to REVIEW; automatic BLOCKED state after exhausted retries; event producers for inbox, approvals, proposals and ERP bridge results; scheduled agent ticks; and permission-scoped runtime job APIs. Queue processing is serial and requires a continuously running Node process; deployment-specific worker supervision remains open. Validation remains deferred.
