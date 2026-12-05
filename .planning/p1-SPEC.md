# P1 SPEC: Core Architecture Unification

**Phase:** P1 — Core Architecture Unification  
**Branch:** `fix/p1-architecture-unification` (to be created from `fix/p0-security-identity`)  
**Base Commit:** Current HEAD of `fix/p0-security-identity`  
**Date:** 2026-12-04

---

## 1. Problem Statement (Why P1 Now)

P0 Security & Identity is **complete and verified**:
- ✅ All 30+ API routes protected with fail-closed middleware
- ✅ 14 distinct permissions defined and enforced
- ✅ Canonical agent identity resolver with legacy adapter working
- ✅ JWT session lifecycle (create/verify/tamper-rejection) tested
- ✅ TypeScript, build, and test suite all passing

**But the architecture has critical structural debt** (per ARCHITECTURE_BLUEPRINT_FULL.md):

| Issue | Impact | Risk |
|-------|--------|------|
| **Dual Database Layers** — Legacy `better-sqlite3` + Current Drizzle | Silent data divergence if env vars differ | 🔴 CRITICAL |
| **Dual Activity Tables** — `activity_events_v2` + `agent_activities_v2` | Write/read mismatch: chat writes to one, profile reads from other | 🔴 CRITICAL |
| **Task System Incomplete** — Legacy `tasks` table, no Drizzle equivalent | Task ops split between layers, no canonical API | 🔴 CRITICAL |
| **Polling-Based Autonomous** — `AutonomousHeartbeat` calls `/api/agents/tick` every 4 min | Not event-driven, no backpressure, hard to scale | 🟡 HIGH |
| **Two Chat Systems** — `/api/chat` (legacy) + `/api/agents/[id]/chat` (Drizzle) | Confusion, duplicate code, inconsistent UX | 🟡 HIGH |
| **Window/Prefs Not Registry-Driven** — Ad-hoc localStorage | No cross-device sync, no server-backed prefs | 🟡 MEDIUM |

---

## 2. Scope (What P1 Delivers)

### 2.1 In Scope

| # | Deliverable | Description |
|---|-------------|-------------|
| **P1.1** | **Single Canonical Database Layer** | Migrate all legacy `better-sqlite3` tables → Drizzle schemas. Remove `src/lib/db/index.ts`. One `DATABASE_URL` source of truth. |
| **P1.2** | **Unified Event/Activity Stream** | Merge `activity_events_v2` + `agent_activities_v2` → single `activity_events_v2` with enriched schema. All producers/consumers use one table. |
| **P1.3** | **Canonical Task System** | Create Drizzle `tasks_v2` schema + `/api/tasks*` routes. Migrate legacy task producers/consumers. Single source of truth. |
| **P1.4** | **Event-Driven Autonomous Runtime** | Replace polling `AutonomousHeartbeat` → event-driven (WebSocket/SSE or cron job + queue). Tick triggered by events, not timer. |
| **P1.5** | **Communication Unification** | Deprecate `/api/chat` (legacy). All chat via `/api/agents/[id]/chat` with Drizzle discussions. Single chat UX. |
| **P1.6** | **Window/Preference Registry** | Server-backed window registry API (`/api/windows*`). localStorage only for ephemeral UI state. |

### 2.2 Out of Scope (Deferred to P2+)

| Item | Reason |
|------|--------|
| Multi-device preference sync (beyond window registry) | Requires user account system |
| Advanced scheduling (cron expressions, recurring tasks) | Can build on event-driven foundation |
| Agent capability manifests / sandbox | Separate capability system |
| Cross-project knowledge graph | Requires P1 foundation first |
| 3D office / voice meetings | Product feature, not architecture |

---

## 3. Falsifiable Acceptance Criteria

| ID | Criterion | Verification |
|----|-----------|--------------|
| **AC-1** | Zero `better-sqlite3` imports in `src/` (except test fixtures) | `grep -r "better-sqlite3" src/ --include="*.ts" --include="*.tsx" \| wc -l` → `0` |
| **AC-2** | Single activity table: all writes/reads use `activity_events_v2` | `grep -r "agent_activities_v2" src/ --include="*.ts" --include="*.tsx" \| wc -l` → `0` |
| **AC-3** | `/api/tasks` CRUD routes exist and pass integration tests | `curl -X POST /api/tasks` → 201; GET → 200; PATCH → 200; DELETE → 200 |
| **AC-4** | No polling tick: `AutonomousHeartbeat.tsx` removed or refactored to event listener | File absent or no `setInterval`/`setTimeout` calling `/api/agents/tick` |
| **AC-5** | `/api/chat` returns 410 Gone with migration header | `curl -X POST /api/chat` → 410 + `X-Deprecated: Use /api/agents/[id]/chat` |
| **AC-6** | Window registry API: GET/POST `/api/windows` with persistence | Create window → persists across reload → visible in other tabs |
| **AC-7** | Single `DATABASE_URL` env var used everywhere | `grep -r "DATABASE_PATH\|better-sqlite3" src/ --include="*.ts" --include="*.tsx" \| wc -l` → `0` |
| **AC-8** | All existing P0 tests still pass | `npm run test:auth` → 0 failures |
| **AC-9** | TypeScript compiles, lint passes, production build succeeds | `npm run typecheck && npm run lint && npm run build` → 0 errors |

---

## 4. Technical Design

### 4.1 Database Migration Strategy

**Principle:** One-time migration, no dual-write period. Use Drizzle migrations.

| Legacy Table (better-sqlite3) | Drizzle Schema (Target) | Notes |
|-------------------------------|-------------------------|-------|
| `agents` | `agents_v2` (exists) | Seed from PERSONAS |
| `channels` | `channels_v2` (new) | DM + team channels |
| `messages` | `discussion_messages_v2` (exists) | Unify with discussions |
| `tasks` | `tasks_v2` (new) | **P1.3 deliverable** |
| `inbox_items` | `inbox_items_v2` (new) | Keep structure, add Drizzle |
| `orders` | `orders_v2` (new) | Keep structure, add Drizzle |
| `approvals` | `approvals_v2` (new) | Keep structure, add Drizzle |
| `memories` | `memories_v2` (new) | Keep structure, add Drizzle |
| `audit_log` | `audit_log_v2` (new) | Keep structure, add Drizzle |
| `usage` | `usage_v2` (new) | Keep structure, add Drizzle |
| `settings` | `settings_v2` (new) | Keep structure, add Drizzle |
| `bridge_jobs` | `bridge_jobs_v2` (new) | Keep structure, add Drizzle |
| `activity_events_v2` | `activity_events_v2` (enrich) | **P1.2 deliverable** |
| `agent_activities_v2` | **REMOVE** | Merge into `activity_events_v2` |

**Migration Order:**
1. Create all `*_v2` Drizzle schemas in `src/db/schema/`
2. Write migration SQL (Drizzle `migrate` or manual)
3. One-time data copy: `INSERT INTO *_v2 SELECT * FROM *` (with column mapping)
4. Verify row counts match
5. Switch all imports: `src/lib/db/index.ts` → `src/db/index.ts`
6. Delete `src/lib/db/index.ts` and `better-sqlite3` dependency

### 4.2 Unified Activity Event Schema

```typescript
// src/db/schema/activityEvents.ts
export const activityEventsV2 = pgTable('activity_events_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull(),        // canonical agent ID
  eventType: text('event_type').notNull(),    // 'autonomous_tick' | 'chat' | 'task_created' | 'order_injected' | ...
  zone: text('zone'),                         // 'desk' | 'boardroom' | 'cafeteria' | 'lazy_room'
  kind: text('kind'),                         // legacy: 'activity' | 'reflection' | 'brief' | ...
  summary: text('summary').notNull(),
  payloadJson: text('payload_json'),          // flexible JSON for event-specific data
  riskLevel: text('risk_level'),              // 'low' | 'medium' | 'high' | 'critical'
  correlationId: text('correlation_id'),      // link related events (e.g., chat thread)
  createdAt: text('created_at').notNull(),    // ISO string
});

// Indexes
export const activityEventsIndexes = [
  index('idx_activity_agent_time').on(activityEventsV2.agentId, activityEventsV2.createdAt),
  index('idx_activity_type_time').on(activityEventsV2.eventType, activityEventsV2.createdAt),
  index('idx_activity_correlation').on(activityEventsV2.correlationId),
];
```

**Event Types (unified):**
| Category | Types |
|----------|-------|
| Autonomous | `autonomous_tick`, `agent_status_change`, `zone_change` |
| Communication | `chat_message`, `discussion_created`, `discussion_message` |
| Tasks | `task_created`, `task_assigned`, `task_status_changed`, `task_completed` |
| Orders/Inbox | `inbox_item_created`, `order_extracted`, `order_approved`, `order_injected`, `order_verified`, `order_failed` |
| Approvals | `approval_requested`, `approval_decided` |
| Proposals | `proposal_created`, `proposal_decided` |
| System | `system_brief`, `system_reflection`, `settings_changed`, `bridge_job_created` |

### 4.3 Canonical Task Schema

```typescript
// src/db/schema/tasks.ts
export const tasksV2 = pgTable('tasks_v2', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  project: text('project'),
  assigneeId: text('assignee_id'),           // canonical agent ID
  status: text('status').notNull().default('INBOX'),  // INBOX | IN_PROGRESS | REVIEW | DONE | ARCHIVED | CANCELLED
  priority: text('priority').notNull().default('medium'), // low | medium | high | critical
  dueAt: text('due_at'),
  createdBy: text('created_by').notNull(),   // canonical agent ID or 'owner'
  evidence: text('evidence'),
  nextAction: text('next_action'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  completedAt: text('completed_at'),
});

// Indexes
export const tasksIndexes = [
  index('idx_tasks_assignee_status').on(tasksV2.assigneeId, tasksV2.status),
  index('idx_tasks_project_status').on(tasksV2.project, tasksV2.status),
  index('idx_tasks_created_by').on(tasksV2.createdBy),
];
```

### 4.4 Event-Driven Autonomous Runtime

**Current (Polling):**
```
Client (AutonomousHeartbeat) --4min--> /api/agents/tick --> LLM calls for 4 agents --> DB writes
```

**Target (Event-Driven):**
```
Event Bus (in-memory or Redis) --event--> Worker Pool --> /api/agents/tick (or direct function) --> LLM calls --> DB writes
                      ▲
                      │
         Events: task_created, order_injected, approval_decided, 
                 inbox_item_new, proposal_created, schedule_tick (cron)
```

**Implementation Options:**
| Option | Pros | Cons | Recommendation |
|--------|------|------|----------------|
| **In-memory event emitter + worker** | Simple, no infra, works in serverless | Single-process only | ✅ **P1: Start here** |
| **Redis Streams + consumer groups** | Horizontal scaling, durability | Extra infra | P2 |
| **pg_notify (PostgreSQL LISTEN/NOTIFY)** | DB-native, no extra infra | Requires pg, not libSQL | If migrate to pg |
| **Vercel Cron + Queue** | Serverless-native | Latency, cost | Alternative |

**P1 Implementation (In-Memory Event Bus):**
```typescript
// src/lib/runtime/eventBus.ts
type EventHandler = (event: AutonomousEvent) => Promise<void>;

interface AutonomousEvent {
  type: 'task_created' | 'order_injected' | 'approval_decided' | 
        'inbox_item_new' | 'proposal_created' | 'schedule_tick';
  payload: Record<string, unknown>;
  timestamp: string;
  correlationId?: string;
}

class EventBus {
  private handlers: Map<string, EventHandler[]> = new Map();
  private tickInterval?: NodeJS.Timeout;

  subscribe(eventType: string, handler: EventHandler) { ... }
  emit(event: AutonomousEvent) { ... }
  startScheduler() { 
    // Replace AutonomousHeartbeat: cron-style tick every 4 min
    this.tickInterval = setInterval(() => 
      this.emit({ type: 'schedule_tick', payload: {}, timestamp: nowIso() }), 
      4 * 60 * 1000 
    );
  }
  stopScheduler() { clearInterval(this.tickInterval); }
}

export const autonomousEventBus = new EventBus();
```

**Worker (replaces tick route logic):**
```typescript
// src/lib/runtime/autonomousWorker.ts
autonomousEventBus.subscribe('schedule_tick', async () => {
  // Same logic as current /api/agents/tick POST but as direct function
  await executeAutonomousTick();
});

autonomousEventBus.subscribe('task_created', async (event) => {
  // Reactive: notify relevant agent, update context
  await notifyAgent(event.payload.assigneeId, 'new_task', event);
});
```

**Migration Path:**
1. Create `eventBus.ts` + `autonomousWorker.ts`
2. Refactor `/api/agents/tick` → call `executeAutonomousTick()` directly (keep route for manual trigger)
3. Remove `AutonomousHeartbeat.tsx` from client
4. Start `eventBus.startScheduler()` in a server-only entry point (e.g., `src/lib/runtime/init.ts` imported in layout)

### 4.5 Communication Unification

**Deprecate `/api/chat`:**
```typescript
// src/app/api/chat/route.ts
export async function POST(req: Request) {
  return NextResponse.json(
    { error: 'Deprecated. Use /api/agents/[id]/chat', migrationGuide: '/docs/chat-migration' },
    { 
      status: 410, 
      headers: { 'X-Deprecated': 'Use /api/agents/[id]/chat' }
    }
  );
}
```

**Unify on `/api/agents/[id]/chat`:**
- Uses Drizzle `discussions_v2` + `discussion_messages_v2`
- Creates `direct-chat-{agentId}` discussion if none exists
- Writes to unified `activity_events_v2` with `eventType: 'chat_message'`

### 4.6 Window Registry API

```typescript
// src/db/schema/windows.ts
export const windowsV2 = pgTable('windows_v2', {
  id: text('id').primaryKey(),           // e.g., 'chat-agent-nour', 'orders-inspector'
  userId: text('user_id').notNull(),     // 'owner' or agent ID
  type: text('type').notNull(),          // 'chat' | 'inspector' | 'panel' | 'dialog'
  title: text('title'),
  bounds: text('bounds'),                // JSON: { x, y, width, height, maximized }
  state: text('state').notNull().default('open'), // open | minimized | closed
  metadata: text('metadata'),            // type-specific data (agentId, orderId, etc.)
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// API: /api/windows
// GET    → list windows for current user
// POST   → create/update window (upsert by id+userId)
// PATCH  → update bounds/state
// DELETE → close window (soft: state='closed')
```

---

## 5. Implementation Task Breakdown

### P1.1: Single Canonical Database Layer

| Task | Description | Files |
|------|-------------|-------|
| **P1.1.1** | Create Drizzle schemas for all legacy tables (`*_v2`) | `src/db/schema/*.ts` |
| **P1.1.2** | Write migration SQL + run against dev DB | `drizzle/migrations/*.sql` |
| **P1.1.3** | Create `src/db/index.ts` with Drizzle client (libSQL) | `src/db/index.ts` |
| **P1.1.4** | Migrate all route handlers: `src/lib/db` → `src/db` | 30+ route files |
| **P1.1.5** | Delete `src/lib/db/index.ts`, remove `better-sqlite3` dep | `package.json`, `src/lib/db/` |
| **P1.1.6** | Update seed logic to use Drizzle | `src/db/seed.ts` |

### P1.2: Unified Activity Stream

| Task | Description | Files |
|------|-------------|-------|
| **P1.2.1** | Enrich `activity_events_v2` schema (add `kind`, `correlationId`, `riskLevel`) | `src/db/schema/activityEvents.ts` |
| **P1.2.2** | Write migration: copy `agent_activities_v2` → `activity_events_v2` | Migration SQL |
| **P1.2.3** | Update `/api/events` to read from unified table | `src/app/api/events/route.ts` |
| **P1.2.4** | Update `/api/agents/activities` to read from unified table | `src/app/api/agents/activities/route.ts` |
| **P1.2.5** | Update all producers (chat, tick, approvals, etc.) to write unified events | Multiple route files |
| **P1.2.6** | Remove `agent_activities_v2` table | Migration SQL |

### P1.3: Canonical Task System

| Task | Description | Files |
|------|-------------|-------|
| **P1.3.1** | Create `tasks_v2` Drizzle schema | `src/db/schema/tasks.ts` |
| **P1.3.2** | Create `/api/tasks` CRUD routes | `src/app/api/tasks/route.ts`, `src/app/api/tasks/[id]/route.ts` |
| **P1.3.3** | Migrate legacy task producers (tick, proposals, approvals) to use `tasks_v2` | Multiple files |
| **P1.3.4** | Add task permissions to auth constants (`canReadTasks`, `canManageTasks`) | `src/lib/auth/constants.ts` |
| **P1.3.5** | Protect task routes with permissions | Route files |

### P1.4: Event-Driven Autonomous Runtime

| Task | Description | Files |
|------|-------------|-------|
| **P1.4.1** | Create `EventBus` + `AutonomousEvent` types | `src/lib/runtime/eventBus.ts` |
| **P1.4.2** | Extract tick logic to `executeAutonomousTick()` function | `src/lib/runtime/autonomousWorker.ts` |
| **P1.4.3** | Refactor `/api/agents/tick` to call shared function | `src/app/api/agents/tick/route.ts` |
| **P1.4.4** | Create server init to start scheduler | `src/lib/runtime/init.ts` |
| **P1.4.5** | Remove `AutonomousHeartbeat.tsx` from client | `src/components/layout/AutonomousHeartbeat.tsx` |
| **P1.4.6** | Add event subscriptions for reactive triggers (task_created, etc.) | `src/lib/runtime/autonomousWorker.ts` |

### P1.5: Communication Unification

| Task | Description | Files |
|------|-------------|-------|
| **P1.5.1** | Deprecate `/api/chat` with 410 response | `src/app/api/chat/route.ts` |
| **P1.5.2** | Update all frontend callers to use `/api/agents/[id]/chat` | Frontend components |
| **P1.5.3** | Verify `/api/agents/[id]/chat` handles all legacy chat features | `src/app/api/agents/[id]/chat/route.ts` |

### P1.6: Window Registry

| Task | Description | Files |
|------|-------------|-------|
| **P1.6.1** | Create `windows_v2` Drizzle schema | `src/db/schema/windows.ts` |
| **P1.6.2** | Create `/api/windows` CRUD routes | `src/app/api/windows/route.ts`, `src/app/api/windows/[id]/route.ts` |
| **P1.6.3** | Add window permissions to auth constants | `src/lib/auth/constants.ts` |
| **P1.6.4** | Update frontend to use server-backed windows | Frontend components |

---

## 6. Dependencies & Ordering

```
P1.1 (DB Layer) ──┬──► P1.2 (Activity) ──► P1.3 (Tasks)
                  ├──► P1.4 (Event Runtime) ──► (uses P1.1, P1.2)
                  ├──► P1.5 (Chat Unify) ──► (uses P1.1)
                  └──► P1.6 (Windows) ──► (uses P1.1)
```

**Critical Path:** P1.1 → P1.2 → P1.3/P1.4/P1.5/P1.6 (can parallelize after P1.1)

---

## 7. Testing Requirements

| Test Type | Coverage |
|-----------|----------|
| **Unit** | EventBus emit/subscribe, task CRUD logic, window registry |
| **Integration** | All new API routes (tasks, windows, unified events), DB migration round-trip |
| **E2E** | Autonomous tick triggered by event (not timer), chat migration, window persistence |
| **Regression** | Full P0 auth test suite must pass |

---

## 8. Rollback Plan

| Scenario | Action |
|----------|--------|
| Migration fails mid-way | `git revert` to `fix/p0-security-identity` HEAD; DB unchanged (migrations not run) |
| Drizzle schema issues | Fix schema, regenerate migration, re-run (dev DB only) |
| Runtime event bus breaks autonomous | Keep `/api/agents/tick` route as fallback; client can temporarily poll |
| Chat unification breaks frontend | Feature flag: `NEXT_PUBLIC_LEGACY_CHAT=true` temporarily re-enables `/api/chat` |

---

## 9. Success Metrics (Post-P1)

| Metric | Target |
|--------|--------|
| Database layer count | 1 (Drizzle only) |
| Activity tables | 1 (`activity_events_v2`) |
| Task API coverage | 100% CRUD + assignment + status transitions |
| Autonomous trigger latency | < 500ms from event to tick start |
| Chat endpoint count | 1 (`/api/agents/[id]/chat`) |
| Window state persistence | Survives reload, cross-tab sync |
| Build + test + typecheck | 0 errors |

---

## 10. Phase Boundary

**P1 Complete When:** All AC-1 through AC-9 verified.  
**P2 Starts:** Multi-agent coordination, capability manifests, advanced scheduling, cross-device sync.