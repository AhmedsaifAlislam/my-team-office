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
- `/tasks` already existed in the branch; this batch aligned its controls with separate create/manage capabilities and only exposes valid next-state choices.
- `CAN_CREATE_TASKS` was incorrectly treated as global task-management authority, which let idea-scout-like roles inherit broad visibility/assignment scope. Global management now requires the management capability; task creators can create their own work, while assignment to other agents remains manager-only.
- DELETE previously archived a task by ID without checking whether a non-manager agent owned or was assigned that task. Archive now uses the same actor-scope resolver as task reads and updates.
- The lifecycle vocabulary, normalized status/priority values, actor scope, and activity events are represented in the canonical API. Task detail now exposes a scoped activity history; task create/update/complete/archive emit runtime signals after commit; task creation triggers an idempotent assignee notification event when the runtime is active. The runtime bus remains in-memory/best-effort, and a dedicated full detail/review workspace remains outstanding.

**Acceptance evidence (deferred)**
- Owner and authorized agents can create, assign, update, review, complete, and reopen tasks within permitted transitions.
- Invalid/nonexistent assignees are rejected; unassignment works intentionally.
- Every material task change is visible in activity history and has correct authorization.

**Current status:** `IMPLEMENTED — CORE WORKFLOW` (canonical task list/create/assign/reassign/status transitions/archive, scoped API access, actor/reason audit payloads, task history panel, and post-commit runtime signals are implemented. A dedicated detail/review workspace and durable runtime delivery remain open; validation deferred).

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
- Full chat, docked chat, and the older `ChatPanel` used separate request/reconciliation paths; they now share the typed `api.chat` transport. The old panel's `dm:<agentId>` selector now resolves through canonical direct discussions instead of incorrectly treating it as a channel ID.
- The deprecated `/api/chat` endpoint remains HTTP 410. The current source inventory found chat consumers in `UnifiedChat`, `DockedChatWindow`, and `ChatPanel`; all three now use the canonical endpoint. Keep the deprecated route until a final repository-wide consumer scan confirms no hidden callers.
- Private channels now have scoped directory/create APIs and chat UI; both requester and responding agent must be channel members. Team/private channel history is returned chronologically, and direct Dock/full-chat cache synchronization is updated.
- Discussion creation now stores a separate title and commits discussion, generated messages, and activity together. User discussion posts also commit message, sequence, updated timestamp, and activity together.
- **OPEN:** Direct messages remain in `discussion_messages_v2`, while team/private messages remain in `messages_v2`. A consolidation/backfill or formally accepted compatibility boundary is still required before Stage 5 sign-off.
- Delegated handoff orchestration, durable retries, streaming, and end-to-end regression remain outstanding.

**Acceptance evidence (deferred)**
- No accidental cross-agent or cross-channel history; requester and responder membership are enforced for private channels.
- Direct/team/private chat works from full chat, docked chat, and the legacy ChatPanel entry point with chronological persisted history.
- All consumers avoid the deprecated `/api/chat` route; storage consolidation/compatibility and routing are auditable.

**Current status:** `IMPLEMENTED — PARTIAL` (shared client transport, direct/team/private channel flows, scoped channel access, discussion title and transactional writes, and chat history reconciliation are implemented. Direct and group/private messages still use separate canonical stores; delegated handoff, durable delivery, final consumer inventory, and validation remain open).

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
- Existing legacy `memories` and any pre-existing `memories_v2` rows are copied separately and non-destructively; migration 0009 adds scope/provenance/lifecycle fields with safe private defaults.
- `src/lib/memory/service.ts` provides scoped listing, lexical ranking, importance/recency scoring, bounded context construction, retrieval counters, and query-hash audit records.
- `src/lib/memory/access.ts` enforces private/team/project scopes; project membership currently derives from active task assignments, excluding completed/archived/cancelled tasks.
- Direct and team/private chat, multi-agent discussions, and autonomous staff ticks retrieve the target agent's own scoped context. Retrieval errors degrade without blocking the primary operation.
- The prompt router marks retrieved memory as untrusted reference data, sanitizes delimiter characters, and caps injected context.
- `/memory` exposes manual create/search/edit/archive, provenance, tags, importance, and retention dates.

**Known findings and remaining work**
- Automatic extraction/reflection from conversations and tasks is not implemented; memory entry is manual/API-driven.
- Ranking is lexical + importance + recency. Semantic/vector retrieval and embedding refresh remain deferred until infrastructure and relevance can be benchmarked.
- Project membership is inferred from active task assignments rather than a canonical project/ACL entity.
- Expired records are filtered from reads, but scheduled retention cleanup and permanent forget/deletion are not implemented; archive remains reversible.
- Conflict resolution, deduplication, approval workflow for shared SOPs, and correction version history remain open.

**Acceptance evidence (deferred)**
- Retrieval is scoped, relevant, attributable, and permission-aware.
- Private memory is never visible across agents; shared/project access follows the permission matrix.
- Corrections and archive/restore are auditable; retention expiry filters records.
- Memory failures degrade safely and do not block basic chat/task operations; retrieved text cannot override system instructions.

**Current status:** `IMPLEMENTED — CORE MEMORY` (schema/migration, legacy + canonical recovery, scope-aware CRUD, provenance/audit, bounded lexical retrieval, UI, and chat/discussion/autonomous injection are implemented. Automatic extraction, semantic search, canonical project ACLs, permanent forget/retention jobs, and advanced conflict governance remain open; validation deferred).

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

**Implemented runtime foundation**
- Additive migration 0010 introduces `runtime_events_v2` with unique dedupe keys, availability, attempts, lease ownership/expiry, error and completion metadata.
- Durable enqueue replaces in-memory delivery as the source of truth. Internal Node mode uses a four-minute durable schedule tick and three-second queue polling; external/serverless mode exposes authenticated scheduler and worker endpoints.
- Workers claim bounded batches of five with conditional updates, 120-second leases renewed every 30 seconds, five attempts, exponential retry/backoff, expired-lease recovery, and dead-letter state.
- Missing event handlers are treated as failures, not silently completed. Consumers use deterministic activity IDs where applicable.
- Task/proposal/approval/inbox/ERP-result producers write their outbox rows in the same transaction as the business mutation.
- Runtime initialization uses process-global guards, one scheduler/worker owner, unsubscribe support, and graceful shutdown.
- Owner/system can inspect the latest queue events and retry dead events; the external runtime token uses timing-safe comparison.
- Migration 0011 adds `assignment_version` to tasks. Assignment events are bound to task + assignee + version; stale events are ignored. The worker moves a valid task through `ASSIGNED` → `IN_PROGRESS` → `REVIEW`, writes draft evidence, and never marks it `DONE` automatically. Five failed attempts block only the matching current assignment.

**Known findings and remaining work**
- Delivery is at-least-once, not exactly-once. Current DB handlers are designed for replay, but any future external side effect must supply its own idempotency key.
- There is no generic cursor-based reconciler for every historical business table. Core producers are transactional; a complete route/event-producer inventory and recovery strategy for legacy/non-transactional producers remain open.
- The actual deployment host must select internal Node timers or external schedules; no host-specific scheduler is configured in source.
- General capability manifests/grants, approval gates for risky external effects, per-agent resource budgets, and external-action brokers remain Stage 8/10 work.
- Queue throughput, multi-instance concurrency, lease renewal under long model calls, and retry/dead-letter behavior are not runtime-tested.

**Acceptance evidence (deferred)**
- Events survive process restart; transactional outbox prevents business/event split commits for covered producers.
- Concurrent workers cannot complete stale leases; task execution cannot persist results after reassignment/version changes.
- Failed current task assignments become BLOCKED after the retry budget; reopened/reassigned versions create new jobs.
- No external action is executed by the task worker; generated work is handed to REVIEW.

**Current status:** `IMPLEMENTED — CORE DURABLE RUNTIME AND TASK EXECUTION` (outbox, leases/renewal, retries, dead-letter, deployment controls, transactional producers, and versioned task execution/review handoff are implemented. Generic reconciliation, host-specific deployment, capability governance, and final validation remain open).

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
| F-037 | Direct and team chat used separate client transports and team UI did not immediately reconcile both persisted message sides | 5 | Unified typed API transport; reconcile persisted human and agent messages in full chat, dock, and ChatPanel |
| F-038 | Private channels had storage/access primitives but no directory, creation API, or chat selector | 5, 9 | Added participant-scoped channel directory/create API and private channel controls in UnifiedChat |
| F-039 | Private-channel requests could select a responding agent outside the channel participant set | 5, 8 | Require both requesting and responding agent to satisfy canonical channel membership |
| F-040 | Discussions had no separate title field and creation/message activity could be partially persisted | 5 | Added title migration/backfill and transactional discussion/message + activity writes |
| F-041 | Discussion endpoints attempted canonical-agent resolution for unsupported non-agent sessions | 5, 8 | Explicitly reject unsupported non-agent/non-owner session types on scoped discussion reads/writes |
| F-042 | Channel history ordering could be unstable for equal timestamps and newest-first API results rendered out of order | 5, 9 | Add message-ID tie-breaker and return the latest channel page in chronological order |
| F-043 | Direct conversations and team/private channels still persist in two separate canonical message stores | 5, 6, 7 | OPEN — unify storage or document an explicit compatibility boundary and migration/backfill plan before stage sign-off |
| F-044 | Legacy memory copy ignored pre-existing `memories_v2` records and new scope/provenance fields | 1, 2, 6 | Copy both canonical and legacy memory sources with safe defaults and no destructive cleanup |
| F-045 | Memory project visibility could include completed-task assignments and manager search/audit context was incomplete | 6, 8, 10 | Exclude DONE/COMPLETED tasks from active project membership; pass manager scope and authenticated actor identity through retrieval audit |
| F-046 | In-memory EventBus delivery could lose critical events on process restart | 7 | Durable `runtime_events_v2` outbox, queue claims, leases, retries, dead-letter and worker controls |
| F-047 | Assigned tasks had no autonomous execution lifecycle or stale-assignment protection | 4, 7 | Add assignment version, version-bound task events, draft generation, REVIEW handoff, and BLOCKED after exhausted retries |
| F-048 | Runtime worker lacked lease renewal and could silently complete events with no registered handler | 7 | Renew leases during handlers; no-handler events retry and dead-letter |
| F-049 | Generic cursor-based reconciliation across all historical business tables is not implemented | 7, 10 | OPEN — audit all producers and add bounded cursor recovery where transactions cannot cover the source mutation |
| F-050 | Route-wide inventory of all event producers and their transactional outbox coverage is not yet independently complete | 7, 10 | OPEN — verify every business mutation and ensure no critical post-commit-only event path remains |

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
| `fix/p1-runtime-data-recovery` | Stage 1 recovery branch |
| `fix/stage-1-dual-database-recovery` | Stage 1 implementation branch |
| `fix/stage-2-canonical-data-contracts` | Stage 2 implementation branch |
| PR #3 | Draft/open; not merged |
| PR #5 | Draft/open; not merged |
| `fix/stage-3-workforce-office` / PR #6 | Draft/open; not merged |
| `fix/stage-4-task-lifecycle` / PR #7 | Draft/open; not merged |
| `fix/stage-5-communication-routing-v3` / PR #18 | Current Stage 5 branch based on latest Stage 4 head; Draft/open |
| PR #14 (`-v2` branch) | Older parallel Stage 5 draft; based on an earlier Stage 4 head and not merged |
| Open Stage 5 finding | F-043: direct and team/private message storage remains split |
| `fix/stage-6-memory-knowledge-v3` / PR #22 | Current Stage 6 branch based on Stage 5 v3; Draft/open |
| `fix/stage-7-durable-runtime-v3` | Current Stage 7 branch based on Stage 6 v3; implementation in progress |
| PR #16 (`-v2` branch) | Older Stage 6 draft based on Stage 5 v2; not merged |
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

- **2026-12-05:** Stage 5 implementation batch: unified direct/team/private chat requests through the typed API client; migrated the older ChatPanel direct-message selector to canonical discussion history; added private channel creation/listing and participant checks for both requester and responding agent; stabilized channel ordering; added discussion titles and migration 0008; made discussion creation and user-message persistence transactional with activity history; fixed the legacy ChatPanel direct-message route and synchronized it with DockedChatWindow. Direct and team/private messages remain in separate canonical stores (F-043 OPEN). No tests or migrations were run.

- **2026-12-05:** Stage 6 implementation batch: added scoped memory schema and migration 0009; extended legacy recovery to copy both legacy `memories` and pre-existing `memories_v2`; implemented private/team/project access, provenance, tags, retention, soft archive/restore, CRUD/search UI, lexical + importance + recency retrieval, bounded untrusted prompt context, and audit/access counts. Injected each target agent's own memory into direct/team/private chat, group discussions, and autonomous staff ticks; manager scope and actor attribution are enforced in retrieval. Automatic extraction, semantic/vector search, canonical project ACLs, and retention/forget jobs remain open. No tests or migrations were run.

- **2026-12-05:** Stage 7 implementation batch: added durable `runtime_events_v2` outbox, unique dedupe keys, atomic claims, 120-second leases with 30-second renewal, five-attempt exponential retries, dead-letter and owner/system inspection/retry; added external worker/scheduler token and internal/external deployment modes; added global runtime lifecycle guards and shutdown cleanup. Made task, proposal, approval, inbox, and ERP result event producers transactional. Added task assignment versioning and a durable `task_assigned` worker that prepares a draft, transitions through IN_PROGRESS to REVIEW, and blocks only the matching assignment after retry exhaustion. Migration 0010/0011 authored but not executed. Generic reconciliation and final event-producer audit remain open. No tests run.
