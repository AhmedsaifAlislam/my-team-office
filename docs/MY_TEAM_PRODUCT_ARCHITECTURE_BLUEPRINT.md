# MY TEAM — Product & Architecture Blueprint

**Audit date:** 2026-12-04  
**Repository:** `AhmedsaifAlislam/my-team-office`  
**Architecture baseline:** `main` at `4e670b240597a6fafe5f9f9672958255422cea1e`  
**PR under parallel validation:** [PR #2 — Unify agent directory across office shell and chat dock](https://github.com/AhmedsaifAlislam/my-team-office/pull/2)  
**PR #2 head inspected:** `fix/agent-directory-single-source` at `747b15216b88a06e2c7d64762f9306da5c0e5b90`  
**Status:** Source audit and proposed architecture only. No runtime tests were executed and no production data was changed.

---

## 1. Executive assessment

The product has two partially overlapping application generations:

1. **Legacy operations layer** — synchronous `better-sqlite3`, legacy `agents/tasks/orders/inbox` tables and persona IDs such as `ops` / `sultan`.
2. **Current AI office layer** — Drizzle over libSQL, `agents_v2`, `desks_v2`, `discussions_v2`, `discussion_messages_v2`, `activity_events_v2`, and a second activity table `agent_activities_v2`.

Both layers can coexist during migration, but ownership boundaries are not yet explicit enough. The highest-risk issue is not the presence of two adapters by itself; it is that application features can write and read different activity stores, and the runtime still contains fixed staff identities despite a dynamic agent directory.

**Recommended target:** retain the legacy operations database as a bounded subsystem until a deliberate migration is approved; make the Drizzle workforce database the single source of truth for current agents, discussions, messages, tasks, and events; expose one canonical event stream; make agent runtime and window definitions registry-driven; and keep all UI persistence behind a server-backed preference API when cross-device behavior is required.

---

## 2. Current architecture map (verified from source)

### Data access

| Layer | Implementation | Configuration | Confirmed domain |
|---|---|---|---|
| Legacy | `better-sqlite3` in `src/lib/db/index.ts` | `DATABASE_PATH`, default `data/office.db` | Legacy agents, tasks, inbox, orders, approvals, memories, bridge jobs, audit and usage |
| Current | Drizzle + `@libsql/client` in `src/db/index.ts` | `DATABASE_URL`, default `file:./data/office.db` | `agents_v2`, desks, discussions/messages, proposals and events |

The defaults point to the same relative SQLite file, but the environment variables are independent. If deployment config sets them to different locations/URLs, the layers can silently operate on different databases. This is a **configuration risk**, not proof that the current deployment is already split.

### Current workforce and chat

- `GET/POST /api/agents` reads and creates rows in Drizzle `agents_v2`, and creates a desk plus an `activity_events_v2` event.
- `POST /api/agents/[id]/chat` uses the Drizzle agent, discussion and message tables, then writes a `message_posted` row to `activity_events_v2`.
- Direct chat uses `disc-direct-{agentId}` when no discussion ID is supplied.
- The AI router obtains primary/fallback model IDs from the agent record and calls the FreeLLM-compatible gateway.

### Activity

There are two distinct activity tables and two APIs:

- `activity_events_v2` → `GET /api/events`.
- `agent_activities_v2` → `GET /api/agents/activities`.

The agent profile page fetches `/api/agents/activities` and consumes its `events` projection. The direct-chat route writes to `activity_events_v2`, not `agent_activities_v2`. Therefore a direct chat reply is not guaranteed to appear in the profile activity timeline. This is a confirmed write/read mismatch.

### Autonomous runtime

`src/lib/ai/autonomous.ts` declares a four-value `StaffAgentId` union and a fixed `STAFF_AGENT_IDS` array (`agent-nour`, `agent-khalifa`, `agent-zein`, `agent-momen`). The public agent creation endpoint creates IDs such as `agent-{timestamp}`. Newly created agents are therefore outside the current autonomous runtime type/registry unless another adapter is added.

### Office windows

`AgentOfficeWindows.tsx` currently:
- builds role-specific window arrays in `getAgentWindows(agent)`;
- stores visibility/order/collapse in browser `localStorage` under an agent-specific key;
- contains hard-coded sample values in several panels (ideas, notes, app status, project progress, audit findings);
- sets an effect dependency to the freshly generated `windows` array, while that effect calls `setWindowStates`.

Because `getAgentWindows` returns a new array on each render, the effect dependency changes after the state update and can repeatedly reinitialize state. This is a concrete render-stability defect to fix before expanding the windows feature. Browser-local storage is not account/device synchronization.

### Design tokens

The token system has primitive, semantic and component layers. The CSS generator emits light overrides under `@media (prefers-color-scheme: light)`, while dark values are the base. The inspected generator does not itself expose an explicit `data-theme`/class override. Confirm how the application theme switch is wired before treating system-preference styles as equivalent to user-selected Light/Dark mode.

### Tasks

The legacy SQLite schema in `src/lib/db/index.ts` defines a `tasks` table and legacy task helpers. A Drizzle `tasks_v2` schema and a current `/api/tasks` route were not found in the inspected paths. The complete route inventory still needs a repository-wide path search before declaring that no current task API exists. Task ownership is therefore **unresolved**, not assumed to be absent.

---

## 3. Findings register

Priority definitions: **P0** blocks safe rollout; **P1** should be resolved before the next feature phase; **P2** should be resolved before broad adoption; **P3** cleanup.

### F-01 — Office windows can continuously reinitialize

- **Priority:** P0 / release blocker for the Office Windows tab.
- **Evidence:** `src/components/agent/AgentOfficeWindows.tsx`: `const windows = getAgentWindows(agent)`; initialization effect depends on `[agent.id, windows]` and calls `setWindowStates(initialStates)`.
- **Impact:** `getAgentWindows` returns a fresh array on each render. State initialization causes another render, which changes the dependency again. This can create a repeated effect/render loop and prevent stable interaction.
- **Proposed fix:** make window definitions referentially stable (memoize the definition builder by the fields it uses, or define descriptors outside render and render their content separately); initialize only when `agent.id` or a stable registry version changes. Avoid putting React element instances in a registry that is recreated every render.
- **Acceptance:** open each supported agent profile, switch to Office Windows, toggle/collapse/reorder a window, and confirm no repeated initialization, no React maximum-update-depth error, and no state reset after unrelated parent renders.

### F-02 — Activity data has two competing sources of truth

- **Priority:** P1.
- **Evidence:** `src/db/schema/events.ts` defines `activity_events_v2`; `src/db/schema/activities.ts` defines `agent_activities_v2`. `/api/events` reads the former; `/api/agents/activities` reads the latter. The direct-chat route inserts into `activity_events_v2`; the agent profile page reads `/api/agents/activities`.
- **Impact:** activity appears inconsistently between global log and employee profile. A user can interpret a missing event as work not having happened. Parallel event IDs and different schemas also complicate deduplication and reporting.
- **Proposed fix:** define one canonical event table and one event service. All producers (chat, task lifecycle, zone/status changes, autonomous ticks, proposals) write through that service. Profile and global views query the same event source with filters. If old rows must be retained, migrate/backfill with deterministic source IDs and a dedupe key.
- **Acceptance:** create one test event per producer; it appears exactly once in global and agent-scoped feeds with identical event ID, timestamp, type, payload and risk metadata.

### F-03 — Autonomous runtime is not dynamic

- **Priority:** P1.
- **Evidence:** `src/lib/ai/autonomous.ts` hard-codes four `StaffAgentId` values and switches on those IDs. `POST /api/agents` creates timestamp-based IDs.
- **Impact:** a newly created employee can exist in the office UI and chat directory but have no autonomous behavior/context. Adding an agent requires code edits in more than one location.
- **Proposed fix:** add a typed runtime-capability registry keyed by `roleCode` or a persisted capability profile. Resolve runtime behavior from the agent record; provide a safe generic runtime for custom roles. Keep privileged capabilities explicit and server-authorized.
- **Acceptance:** create a fifth custom agent through the API; it appears in the directory, can chat, receives a generic runtime context, and is not silently skipped by autonomous scheduling. A role-specific agent retains its intended specialized behavior.

### F-04 — Database adapters have independent connection configuration

- **Priority:** P1.
- **Evidence:** `src/lib/db/index.ts` opens `better-sqlite3` from `DATABASE_PATH`; `src/db/index.ts` opens libSQL from `DATABASE_URL`. Their defaults both target `data/office.db`, but their overrides are independent.
- **Impact:** an environment misconfiguration can make legacy tasks/orders and current agents/events appear to belong to one application while residing in different files or services. A migration or backup may cover one and omit the other.
- **Proposed fix:** document explicit ownership and deployment configuration. During coexistence, derive both adapters from one validated database-location setting when they are expected to share a file; otherwise name and monitor them as separate stores. Add startup diagnostics that report sanitized database identity (never credentials).
- **Acceptance:** in each deployment environment, verify both adapters resolve to the intended database identity; create/read a harmless transaction in each domain; confirm backup and restore cover every active store.

### F-05 — Office windows mix real UI with sample data

- **Priority:** P1.
- **Evidence:** `AgentOfficeWindows.tsx` contains hard-coded ideas, research dates, app health/issues, project progress and audit findings.
- **Impact:** sample metrics can be mistaken for live employee activity or real system health. This undermines trust in the employee dashboard.
- **Proposed fix:** label sample content explicitly as demo data or replace it with typed API-backed data. Every panel should declare its data source, loading state, empty state, stale state and error state. Never present fabricated status/issue counts as operational facts.
- **Acceptance:** no production panel displays seeded sample metrics; every visible count/value can be traced to an API response or is visibly marked as demo.

### F-06 — Browser-only window preferences

- **Priority:** P2.
- **Evidence:** `AgentOfficeWindows.tsx` reads/writes `localStorage` with `agent-office-windows-{agentId}`.
- **Impact:** layout preferences are lost across browsers/devices and are not shared across user sessions. This may be acceptable for a personal preference, but not for a team-wide office layout.
- **Proposed fix:** decide whether preferences are user-local or team-shared. If user-local across devices, persist by authenticated user + agent + window ID in the server store. If intentionally local, document the limitation and add schema versioning to the stored payload.
- **Acceptance:** test reload, new tab, another browser/device and another signed-in user; behavior must match the chosen ownership policy.

### F-07 — Local fallback metadata is inaccurate on generation failure

- **Priority:** P2.
- **Evidence:** `src/app/api/agents/[id]/chat/route.ts` catches router failure, constructs a local fallback reply with `modelUsed: 'fallback'`, but sets `usedFallback: false`.
- **Impact:** telemetry and UI can report that fallback was not used even though the generated reply was the local fallback. This makes provider reliability analysis inaccurate.
- **Proposed fix:** model the result explicitly (provider fallback vs local canned fallback) with fields such as `fallbackKind: 'provider' | 'local' | null`, `degraded`, `reason`, and the actual provider error class. Do not expose secrets or raw sensitive response bodies.
- **Acceptance:** simulate primary failure, provider fallback success, both provider calls failing, empty response and local degraded response; metadata must accurately identify the path in each case.

### F-08 — Theme token output needs explicit-mode verification

- **Priority:** P2.
- **Evidence:** `src/lib/design-tokens/index.ts` generates dark base variables and light overrides using `prefers-color-scheme`.
- **Impact:** explicit in-app theme selection may diverge from OS preference unless another stylesheet/provider overrides these values.
- **Proposed fix:** define one theme contract (e.g. `data-theme="light|dark"`) and ensure tokens, Tailwind utilities and component surfaces all use it. Keep system preference only as the initial default.
- **Acceptance:** with OS dark + app Light and OS light + app Dark, all core pages and floating windows retain the selected app theme with readable contrast.

### F-09 — Task ownership/API inventory is incomplete

- **Priority:** P1 until resolved.
- **Evidence:** legacy `tasks` table and helpers exist in `src/lib/db/index.ts`; no Drizzle task schema or `src/app/api/tasks/route.ts` was found at the inspected candidate paths.
- **Impact:** task creation, assignment, status transitions and agent context may be split between the legacy and current data layers.
- **Proposed fix:** complete a repository-wide route/import inventory. Then designate one canonical task store and service; add explicit migration/compatibility adapters only if needed. Do not create a parallel `tasks_v2` table before locating all existing task producers and consumers.
- **Acceptance:** create/update/assign/transition a task through the supported API; the same record is reflected in the task board, agent context and activity stream exactly once.

---

## 4. Target architecture

### 4.1 Bounded domains

| Domain | Target owner | Rule |
|---|---|---|
| Legacy Sultan operations (orders, inbox, ERP bridge) | Legacy operations adapter until migration is approved | No new workforce/chat features should depend on legacy persona tables |
| Workforce directory and desks | Drizzle workforce service | `agents_v2` is canonical for current AI employees |
| Discussions and direct messages | Drizzle discussion service | One stable discussion ID and persisted message history |
| Tasks | One canonical task service (decision pending inventory) | No dual writes without an explicit transactional outbox |
| Activity/audit events | One canonical event service/table | Every producer writes once; every view filters the same source |
| AI routing | Agent runtime + provider adapter | Provider selection, fallback, degradation and telemetry are explicit |
| Office windows | Window registry + data adapters | Registry defines capabilities; components render data, never invent live metrics |
| User preferences | Preference service or explicitly local schema | Ownership and synchronization policy are explicit |
| Design system | Semantic token contract | App-selected theme overrides OS preference |

### 4.2 Request flows

**Chat flow**

1. Validate agent ID and request payload.
2. Resolve canonical agent and runtime capability.
3. Load bounded discussion history.
4. Persist user message with a unique request/message ID.
5. Call primary model, then configured provider fallback.
6. If both fail, generate a local degraded reply with truthful metadata.
7. Persist assistant message and one canonical activity event.
8. Return persisted message IDs, discussion ID, model/fallback metadata.
9. Publish a discussion-updated signal; clients refetch by discussion ID and reconcile by message ID.

**Task flow**

1. Validate actor, task, assignee and allowed transition.
2. Persist task mutation and event in one transaction where possible.
3. Update agent context from canonical task queries.
4. Emit one event with `taskId`, previous/new status and actor.
5. Consumers refresh from server; UI optimistic updates reconcile by task ID/version.

**Agent creation flow**

1. Validate role/capabilities server-side.
2. Create agent + desk transactionally.
3. Register generic runtime by default; apply role-specific capabilities by registry.
4. Emit one `agent.created` event.
5. Refresh OfficeShell directory and map from the same API source.

### 4.3 Canonical event contract

Suggested minimum shape:

```ts
type ActivityEvent = {
  id: string;
  agentId: string | null;
  actorId: string | null;
  eventType: string;
  zone: string | null;
  summary: string;
  payload: Record<string, unknown>;
  riskLevel: 'low' | 'medium' | 'high';
  source: 'chat' | 'task' | 'runtime' | 'office' | 'system';
  entityType?: string;
  entityId?: string;
  requestId?: string;
  createdAt: string;
};
```

Add a unique idempotency key for producer retries. Avoid deduplicating solely by summary prefix or adjacency; two legitimate events can have identical text.

---

## 5. Combined acceptance plan — PR #2 + next phase

Run this as **one integrated validation cycle** after the next implementation batch is assembled. Do not split into repeated partial browser rounds.

### A. Build and static checks

- [ ] Install from the lockfile with the repository's supported package manager.
- [ ] `npm run typecheck` (or the lockfile's package-manager equivalent).
- [ ] `npm run build`.
- [ ] Record exact command, exit code and first actionable error.
- [ ] No claim of test coverage until a test runner and tests are actually added and run.

### B. PR #2 — directory, shell, map and chat windows

- [ ] `/` loads the same dynamic agent directory used by Sidebar and ChatDock.
- [ ] Directory refresh does not unmount OfficeMap or reset the current view.
- [ ] Add a test agent; it appears once in map, sidebar and chat dock.
- [ ] Move two agents into the same zone; markers remain distinct and labels do not overlap materially.
- [ ] Compact Sidebar still exposes its chat action.
- [ ] Header, Sidebar, status bar and page content do not overlap after refresh or scroll.
- [ ] Open Khalifa, Zein, Yusuf and Momen docked windows together; no unintended shrinking, clipping or off-screen controls.
- [ ] Horizontal dock scrolling works in RTL; each window retains readable width.
- [ ] Docked `Open full` navigates to `/chat` with the same agent selected.
- [ ] Send from dock → full page and full page → dock; both views converge on the same persisted messages.
- [ ] Each user/assistant message appears once after refresh, tab switching and event synchronization.
- [ ] Yusuf chat failure is captured with HTTP status, sanitized response body, request ID and provider failure classification.
- [ ] Verify no regression in `/chat`, `/office` and `/agent/[id]`.

### C. Activity and data consistency

- [ ] A direct chat reply appears in both global and agent-scoped activity views.
- [ ] Task created/assigned/started/completed/blocked events appear exactly once.
- [ ] Zone/status change appears exactly once.
- [ ] Autonomous tick/event appears exactly once.
- [ ] IDs, timestamps, risk level and payload agree across views.
- [ ] Activity timeline grouping by date is stable across timezone boundaries.
- [ ] Repeated polling/refresh does not create duplicate events.

### D. Agent runtime and windows

- [ ] Create a fifth agent with a custom role code and model configuration.
- [ ] Agent is included in the runtime with generic safe behavior.
- [ ] Existing four role-specific agents retain their specialized prompts/capabilities.
- [ ] Unsupported capabilities are denied server-side, not merely hidden in the UI.
- [ ] Office Windows opens without render loops or maximum update depth errors.
- [ ] Toggle, collapse, reorder, hide/show and reset remain stable after parent refresh.
- [ ] Every non-demo window uses a real API source and displays loading/empty/error/stale states.
- [ ] Window preference behavior matches the declared local-vs-account policy.

### E. Tasks

- [ ] Complete task API and import inventory before writing tests.
- [ ] Create task with title, description, priority and assignee.
- [ ] Update task fields and assignment.
- [ ] Exercise every allowed status transition and reject invalid transitions.
- [ ] Verify task board, agent context and activity feed agree.
- [ ] Verify retries do not create duplicate task events.
- [ ] Test cleanup using isolated test records; do not mutate real work items.

### F. Theme, RTL and viewport matrix

Test each route (`/`, `/chat`, `/office`, `/agent/[id]`) in both explicit Light and Dark mode, with RTL enabled.

| Viewport | Primary checks |
|---|---|
| 1920×1080 | full shell, map density, multiple dock windows |
| 1366×768 | header/sidebar/content height and scroll |
| 960×900 | compact navigation and dock overflow |
| 768×900 | tablet layout, map and sidebar behavior |
| 390×844 | mobile overflow, readable chat input and actions |
| 360×800 | minimum-width clipping and touch targets |

Pass criteria:
- no unintended page-level horizontal scroll;
- no overlap between header, Sidebar, content and status bar;
- dock controls remain reachable;
- Arabic text is not clipped or visually reordered;
- focus, hover, disabled, loading and error states remain legible in both themes.

---

## 6. Implementation sequence

1. **Stabilize the Office Windows render lifecycle** (F-01) and mark all static panels as demo until API-backed.
2. **Unify activity writes/reads** (F-02) behind one service and one schema.
3. **Inventory task producers/consumers**, then select canonical task ownership (F-09).
4. **Make agent runtime registry-driven** (F-03), with generic runtime and explicit capabilities.
5. **Resolve DB configuration ownership** (F-04) and document deployment invariants.
6. **Correct fallback telemetry** (F-07) and add deterministic failure simulations.
7. **Formalize theme selection** (F-08).
8. **Decide preference scope** and migrate window settings if cross-device behavior is required (F-06).
9. Run the combined acceptance plan once against the assembled branch, then collect the user's browser screenshots and the exact remaining console/network errors.

---

## 7. Validation boundary and open questions

### Verified by source inspection
- PR #2 is open, draft, not merged, and targets `main`.
- PR #2 head is `747b15216b88a06e2c7d64762f9306da5c0e5b90`; it is 7 commits ahead and 0 behind according to the current PR metadata.
- PR #2 changes exactly 10 application files.
- `AGENT.md` surgical-edit and evidence-before-success rules were read.
- Two database adapters and their independent environment variables were inspected.
- The two activity tables/APIs and the chat write/profile read mismatch were inspected.
- The fixed autonomous agent list, office-window initialization effect, localStorage persistence and sample panels were inspected.
- `package.json` exposes `typecheck` and `build`; no test script is declared.

### Not executed
- TypeScript, production build, unit/integration tests.
- Browser/runtime checks at any viewport.
- Live LLM request or provider-fallback simulation.
- Database identity verification in the deployed environment.
- Task API inventory across every route/import.
- Migration, data backfill or destructive test.

### Required evidence before closeout
- Browser console/network details for the Yusuf response failure.
- The two remaining `2 Issues` messages (exact text and source location).
- Deployment values for `DATABASE_PATH` and `DATABASE_URL` with secrets redacted.
- Confirmation whether window preferences are intended to be personal or shared.
- Confirmation of the canonical task board/API path after repository-wide route inventory.

**No merge recommendation is made by this document.** PR #2 remains isolated until the combined validation cycle passes and the user approves the next action.
