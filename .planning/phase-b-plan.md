# Phase B: Centralized Authentication Architecture Plan

**Branch:** `fix/p0-security-identity`  
**Based on:** Phase A Inventory (30 routes audited)

---

## Design Goals

1. **Fail-Closed Middleware** - All routes protected by default, explicit opt-out for public endpoints
2. **Permission Matrix** - 11+ distinct permissions mapped to routes
3. **Canonical Agent Identity** - Single source of truth with legacy adapter
4. **Session Verification** - Real validation, not just cookie presence
5. **Bridge/Extension Auth** - Preserved but hardened
6. **No Breaking Changes** - Legacy IDs continue to work via adapter

---

## 1. Permission Matrix (11+ Permissions)

### Current 7 Permissions (from `AgentPermissions` in types.ts)
| Permission | Description |
|------------|-------------|
| `canReadInbox` | Read inbox items |
| `canCreateTasks` | Create tasks |
| `canPrepareInjection` | Prepare ERP injection payloads |
| `canInject` | Execute ERP injection |
| `canSendExternal` | Send external messages |
| `canApprove` | Approve/reject approvals |
| `canManageAgents` | CRUD agents |

### New 5+ Permissions (Total: 12+)
| Permission | Description | Routes Requiring |
|------------|-------------|------------------|
| `canReadState` | Read full office state | `/api/state`, `/api/health` |
| `canManageDiscussions` | Create/participate in discussions | `/api/discussions*`, `/api/agents/[id]/chat` |
| `canManageProposals` | Create/decide proposals | `/api/proposals*`, `/api/approvals*` |
| `canManageSettings` | Read/write system settings | `/api/settings`, `/api/bridge/config` |
| `canTriggerAutonomous` | Trigger agent ticks/processes | `/api/agents/tick`, `/api/process`, `/api/inject` |
| `canReadDebug` | Access debug endpoints | `/api/debug-env` (owner only) |
| `canManageBridge` | Full bridge job control | `/api/bridge/jobs*` |

### Role-Based Permission Mapping

| Role | Permissions |
|------|-------------|
| **Owner (Saif/Sultan)** | ALL 12+ permissions |
| **Ops Manager (نور/agent-nour)** | `canReadInbox`, `canCreateTasks`, `canPrepareInjection`, `canReadState`, `canManageDiscussions`, `canManageProposals`, `canTriggerAutonomous`, `canManageAgents` |
| **Systems Engineer (خليفة/agent-khalifa)** | `canReadInbox`, `canPrepareInjection`, `canInject`, `canReadState`, `canTriggerAutonomous` |
| **Idea Scout (زين/agent-zein)** | `canReadInbox`, `canCreateTasks`, `canReadState`, `canManageDiscussions` |
| **App Auditor (مؤمن/agent-momen)** | `canReadInbox`, `canReadState`, `canManageDiscussions`, `canTriggerAutonomous` |
| **Bridge/Extension** | `canManageBridge`, `canReadInbox` (via bridge token) |
| **Unauthenticated** | NONE (fail-closed) |

---

## 2. Canonical Agent Identity System

### Identity Sources (Current - Must Consolidate)

| Source | IDs | Status |
|--------|-----|--------|
| Database `agents_v2` | Dynamic (created via API) | **CANONICAL SOURCE** |
| `PERSONAS` (personas.ts) | `ops`, `sultan` + 4 seeds | Seed data only |
| `TEAM_MEMBERS` (team.ts) | `agent-nour`, `agent-khalifa`, `agent-zein`, `agent-momen` | Legacy UI |
| `STAFF_AGENT_IDS` (autonomous.ts) | Same 4 as TEAM_MEMBERS | Autonomous ticks |
| `OPS_AGENT_ID` / `SULTAN_AGENT_ID` | `ops`, `sultan` | Hardcoded constants |

### Design: Single Canonical Source + Adapter

```
┌─────────────────────────────────────────────────────────────┐
│                    CANONICAL SOURCE                         │
│              Database: agents_v2 table                      │
│  (id, name, roleTitle, roleCode, personaPrompt, etc.)      │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                   IDENTITY RESOLVER                          │
│  src/lib/auth/identity.ts                                    │
│  - resolveAgentId(input: string): CanonicalAgentId          │
│  - getAgentPermissions(agentId): AgentPermissions            │
│  - getAgentRole(agentId): AgentRole                          │
│  - isLegacyId(id): boolean                                   │
│  - LegacyAdapter: maps old IDs → canonical IDs               │
└─────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
        ┌──────────┐   ┌──────────┐   ┌──────────┐
        │  Middle  │   │   API    │   │ Autonomous│
        │  Auth    │   │  Routes  │   │  Tick    │
        └──────────┘   └──────────┘   └──────────┘
```

### Legacy ID Mapping Table

| Legacy ID | Canonical ID | Source | Notes |
|-----------|-------------|--------|-------|
| `ops` | `ops` (or DB lookup) | PERSONAS/OPS_AGENT_ID | System agent |
| `sultan` | `sultan` (or DB lookup) | PERSONAS/SULTAN_AGENT_ID | System agent |
| `agent-nour` | DB agent with name="نور" | TEAM_MEMBERS | UI agent |
| `agent-khalifa` | DB agent with name="خليفة" | TEAM_MEMBERS | UI agent |
| `agent-zein` | DB agent with name="زين" | TEAM_MEMBERS | UI agent |
| `agent-momen` | DB agent with name="مؤمن" | TEAM_MEMBERS | UI agent |
| `owner` | Special: `owner` (human) | Chat/Discussions | Not an agent |

### Adapter Rules
1. **Never create third identity definition** - All routes use resolver
2. **DB is source of truth** - Seed data only used for initialization
3. **Fallback chain**: Input ID → DB exact match → DB name match → Legacy map → Reject
4. **`owner` is special** - Human user, not in agents table, has all permissions

---

## 3. Authentication Middleware Architecture

### File Structure
```
src/lib/auth/
├── index.ts              # Exports & types
├── middleware.ts         # Next.js middleware (fail-closed)
├── session.ts            # Session verification & management
├── permissions.ts        # Permission matrix & checks
├── identity.ts           # Canonical agent resolver + adapter
├── bridge.ts             # Bridge token validation
└── constants.ts          # Public routes, permission enums
```

### Middleware Flow (Fail-Closed)

```typescript
// src/middleware.ts (replaces current)
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. ALWAYS allow static/next assets
  if (isStaticAsset(pathname)) return NextResponse.next();

  // 2. ALWAYS allow login page & auth endpoints
  if (isPublicAuthPath(pathname)) return NextResponse.next();

  // 3. Check for session (cookie OR Authorization header)
  const session = await verifySession(request);
  
  // 4. FAIL-CLOSED: No valid session → 401 (API) or redirect (pages)
  if (!session) {
    return isApiRoute(pathname) 
      ? json401('Authentication required')
      : redirectToLogin(pathname);
  }

  // 5. Attach session to request for downstream use
  request.headers.set('x-session-user', JSON.stringify(session));
  request.headers.set('x-session-permissions', JSON.stringify(session.permissions));

  // 6. Route-level authorization (checked in route handlers via helper)
  // Middleware does NOT do fine-grained authz - routes do

  return NextResponse.next();
}
```

### Session Verification (`src/lib/auth/session.ts`)

```typescript
interface Session {
  userId: string;           // Canonical agent ID or 'owner'
  userType: 'agent' | 'owner' | 'bridge';
  permissions: Permission[]; // Computed from role
  issuedAt: number;
  expiresAt: number;
  // NO static values - cryptographically signed
}

// Cookie-based session (for browser)
async function verifyCookieSession(request: NextRequest): Promise<Session | null>

// Bearer token session (for API clients)
async function verifyBearerSession(request: NextRequest): Promise<Session | null>

// Bridge token session (for extension)
async function verifyBridgeSession(request: NextRequest): Promise<Session | null>

// Unified entry point
export async function verifySession(request: NextRequest): Promise<Session | null> {
  // Priority: Bearer > Cookie > Bridge
  return verifyBearerSession(request) 
      ?? await verifyCookieSession(request)
      ?? await verifyBridgeSession(request);
}
```

### Permission Check Helper (for route handlers)

```typescript
// src/lib/auth/permissions.ts
export function requirePermission(
  request: NextRequest, 
  permission: Permission
): { authorized: boolean; session?: Session } {
  const session = getSessionFromHeaders(request);
  if (!session) return { authorized: false };
  
  const hasPermission = session.permissions.includes(permission) 
      || session.permissions.includes('*'); // Owner wildcard
  
  return { authorized: hasPermission, session };
}

// Usage in route:
export async function POST(req: NextRequest) {
  const { authorized, session } = requirePermission(req, 'canInject');
  if (!authorized) return json403('Permission denied: canInject required');
  // ... handler logic
}
```

---

## 4. Route Protection Plan

### Public Routes (No Auth Required)
| Route | Reason |
|-------|--------|
| `/api/auth/login` | Login endpoint |
| `/api/health` | Health check (read-only, low sensitivity) |

### Protected Routes - Grouped by Permission

| Permission | Routes |
|------------|--------|
| `canReadState` | `/api/state`, `/api/health` (detailed), `/api/events`, `/api/zones` (GET), `/api/agents` (GET), `/api/agents/activities`, `/api/memories`, `/api/discussions` (GET), `/api/discussions/[id]`, `/api/proposals` (GET), `/api/orders/[id]` (GET), `/api/inbox` (GET), `/api/bridge/jobs` (GET), `/api/bridge/config` |
| `canManageAgents` | `/api/agents` (POST), `/api/agents/[id]/windows`, `/api/zones` (PATCH) |
| `canManageDiscussions` | `/api/discussions` (POST), `/api/discussions/[id]/messages`, `/api/agents/[id]/chat`, `/api/chat` |
| `canManageProposals` | `/api/proposals` (POST), `/api/proposals/[id]`, `/api/approvals/[id]` |
| `canTriggerAutonomous` | `/api/agents/tick`, `/api/process`, `/api/inject`, `/api/brief`, `/api/reflection` |
| `canManageSettings` | `/api/settings` (GET, POST), `/api/bridge/config` |
| `canManageBridge` | `/api/bridge/jobs`, `/api/bridge/jobs/[id]/claim`, `/api/bridge/jobs/[id]/result`, `/api/inbox` (POST) |
| `canReadDebug` | `/api/debug-env` (Owner only) |

---

## 5. Bridge/Extension Auth Hardening

### Current Issues
- `/api/bridge/config` **EXPOSES TOKEN** to anyone (GET, no auth)
- `isLocalRequest()` uses spoofable `Host` header
- Bridge token = single shared secret

### Hardening Plan
1. **Remove `/api/bridge/config` GET** or protect with `canManageSettings`
2. **Bootstrap flow**: Extension gets token via separate secure channel (env var, manual config)
3. **Replace `isLocalRequest()`** with proper network check or remove localhost bypass
4. **Add token rotation** capability
5. **Rate limiting** on bridge endpoints

---

## 6. Debug Endpoint Protection

| Endpoint | Protection |
|----------|------------|
| `/api/debug-env` | **REMOVE in production** or `canReadDebug` (Owner only) |
| `/api/settings` (GET exposes bridge token) | `canManageSettings` only |

---

## 7. Implementation Tasks (Priority Order)

### Task B1: Core Auth Library
- [ ] Create `src/lib/auth/constants.ts` - Permission enum, public routes
- [ ] Create `src/lib/auth/identity.ts` - Canonical resolver + legacy adapter
- [ ] Create `src/lib/auth/permissions.ts` - Permission matrix, role mapping, check helpers
- [ ] Create `src/lib/auth/session.ts` - Session verification (cookie, bearer, bridge)
- [ ] Create `src/lib/auth/bridge.ts` - Bridge token validation
- [ ] Create `src/lib/auth/index.ts` - Barrel exports

### Task B2: Middleware
- [ ] Replace `src/middleware.ts` with fail-closed version
- [ ] Add matcher config for all routes
- [ ] Test middleware doesn't break static assets

### Task B3: Route Protection (Incremental)
- [ ] Protect `/api/state` (canReadState)
- [ ] Protect `/api/agents*` (canReadState, canManageAgents, canManageDiscussions)
- [ ] Protect `/api/discussions*` (canManageDiscussions)
- [ ] Protect `/api/proposals*` & `/api/approvals*` (canManageProposals)
- [ ] Protect `/api/bridge*` & `/api/inbox` POST (canManageBridge)
- [ ] Protect `/api/settings` & `/api/bridge/config` (canManageSettings)
- [ ] Protect `/api/agents/tick`, `/api/process`, `/api/inject`, `/api/brief`, `/api/reflection` (canTriggerAutonomous)
- [ ] Protect `/api/chat`, `/api/agents/[id]/chat` (canManageDiscussions)
- [ ] Protect `/api/debug-env` (canReadDebug - owner only)
- [ ] Protect `/api/health` detailed (canReadState)
- [ ] Protect `/api/zones`, `/api/events`, `/api/memories`, `/api/agents/activities` (canReadState)

### Task B4: Session Management
- [ ] Implement proper session creation in `/api/auth/login` (JWT or signed cookie)
- [ ] Add `/api/auth/verify` endpoint for client-side session check
- [ ] Add `/api/auth/logout` endpoint
- [ ] Session expiration & rotation

### Task B5: Testing & Verification
- [ ] Unit tests for identity resolver
- [ ] Unit tests for permission checks
- [ ] Integration tests for middleware
- [ ] Integration tests for each protected route group
- [ ] Test legacy ID adapter compatibility
- [ ] Test bridge token auth still works

---

## 8. Files to Create/Modify

| File | Action | Description |
|------|--------|-------------|
| `src/lib/auth/constants.ts` | CREATE | Permission enum, public route list |
| `src/lib/auth/identity.ts` | CREATE | Canonical resolver + legacy adapter |
| `src/lib/auth/permissions.ts` | CREATE | Permission matrix, role mapping, helpers |
| `src/lib/auth/session.ts` | CREATE | Session verification (multi-strategy) |
| `src/lib/auth/bridge.ts` | CREATE | Bridge token validation |
| `src/lib/auth/index.ts` | CREATE | Barrel exports |
| `src/middleware.ts` | REPLACE | Fail-closed middleware |
| `src/app/api/auth/login/route.ts` | MODIFY | Proper session creation |
| `src/app/api/auth/verify/route.ts` | CREATE | Session verification endpoint |
| `src/app/api/auth/logout/route.ts` | CREATE | Logout endpoint |
| `src/app/api/bridge/config/route.ts` | MODIFY | Protect or remove |
| `src/app/api/debug-env/route.ts` | MODIFY | Protect or remove |
| All 30 route.ts files | MODIFY | Add permission checks |

---

## 9. Success Criteria

- [ ] All 30 routes have explicit permission checks
- [ ] Middleware is fail-closed (unknown routes → 401)
- [ ] 12+ distinct permissions defined and used
- [ ] Canonical agent identity resolver works for all legacy IDs
- [ ] No route trusts `localhost` alone
- [ ] No route uses cookie-only without verification
- [ ] Bridge token not exposed via `/api/bridge/config`
- [ ] Debug endpoint protected/removed
- [ ] Unit tests pass for auth library
- [ ] Integration tests pass for protected routes
- [ ] TypeScript compiles without errors
- [ ] Lint passes
- [ ] Production build succeeds

---

## 10. Rollback Plan

If issues arise:
1. Git revert to `integration/pr1-pr2-reconciled` (b0b1e4e)
2. Branch `fix/p0-security-identity` preserved for re-attempt
3. No destructive migrations performed
4. Legacy IDs never deleted - only adapted