# Phase A: Full API Security Inventory

**Branch:** `fix/p0-security-identity`  
**Base:** `integration/pr1-pr2-reconciled` (HEAD: b0b1e4e)  
**Date:** 2026-12-04

---

## Summary

**Total API Routes: 30**  
**Routes with NO auth: 21**  
**Routes with bridge-token only: 4**  
**Routes with auth-token cookie: 0 (cookie checked only in middleware for non-API paths)**  
**Routes with mixed auth: 5** (localhost OR bridge-token)

---

## Inventory Table

| # | Route | Methods | Operation Type | Current Auth | AuthZ | Risk Level | Notes |
|---|-------|---------|----------------|--------------|-------|------------|-------|
| 1 | `/api/agents` | GET, POST | List/Create agents | **NONE** | None | 🔴 CRITICAL | Creates agents with personas, mutations |
| 2 | `/api/agents/[id]/chat` | POST | Agent chat/completion | **NONE** | None | 🔴 CRITICAL | LLM calls, agent impersonation |
| 3 | `/api/agents/activities` | GET | Read activity events | **NONE** | None | 🟡 MEDIUM | Information disclosure |
| 4 | `/api/agents/tick` | POST | Autonomous agent tick | **NONE** | None | 🔴 CRITICAL | Triggers autonomous LLM actions for all staff agents |
| 5 | `/api/agents/[id]/windows` | GET, PUT | Read/Write window prefs | **NONE** | None | 🟡 MEDIUM | Agent UI state manipulation |
| 6 | `/api/discussions` | GET, POST | List/Create discussions | **NONE** | None | 🔴 CRITICAL | Creates LLM-driven discussions |
| 7 | `/api/discussions/[id]` | GET | Read discussion messages | **NONE** | None | 🟡 MEDIUM | Information disclosure |
| 8 | `/api/discussions/[id]/messages` | POST | Post message to discussion | **NONE** | None | 🔴 CRITICAL | Can post as any agentId (including 'owner') |
| 9 | `/api/proposals` | GET, POST, PATCH | List/Create/Update proposals | **NONE** | None | 🔴 CRITICAL | Decision-making, converts to tasks |
| 10 | `/api/proposals/[id]` | PATCH | Decide proposal (approve/reject) | **NONE** | None | 🔴 CRITICAL | Owner-only decisions, no verification |
| 11 | `/api/approvals/[id]` | POST | Approve/reject approval | **NONE** | None | 🔴 CRITICAL | High-risk approvals (ERP injection, cost) |
| 12 | `/api/orders/[orderId]` | PATCH | Update order fields | **NONE** | None | 🔴 CRITICAL | Modifies injection-ready orders |
| 13 | `/api/inject` | POST | Create ERP injection job | **NONE** | None | 🔴 CRITICAL | Triggers external ERP writes |
| 14 | `/api/process` | POST | Process inbox items | **NONE** | None | 🔴 CRITICAL | Triggers pipeline, creates orders |
| 15 | `/api/bridge/jobs` | GET | List bridge jobs | **Bridge Token** | Bridge-only | 🟡 MEDIUM | External extension access |
| 16 | `/api/bridge/jobs/[id]/claim` | POST | Claim bridge job | **Bridge Token** | Bridge-only | 🟡 MEDIUM | External extension access |
| 17 | `/api/bridge/jobs/[id]/result` | POST | Submit bridge job result | **Bridge Token** | Bridge-only | 🟡 MEDIUM | External extension access |
| 18 | `/api/bridge/config` | GET | Get bridge config/token | **NONE** | None | 🔴 CRITICAL | **EXPOSES BRIDGE TOKEN** to anyone! |
| 19 | `/api/inbox` | GET, POST | List/Create inbox items | **Localhost OR Bridge Token** | Bridge/Local | 🟡 MEDIUM | Accepts `isLocalRequest()` check |
| 20 | `/api/memories` | GET | Read agent memories | **NONE** | None | 🟡 MEDIUM | Information disclosure |
| 21 | `/api/events` | GET | Read activity events | **NONE** | None | 🟡 MEDIUM | Information disclosure |
| 22 | `/api/zones` | GET, PATCH | Read/Update agent zones | **NONE** | None | 🟡 MEDIUM | Agent location/status manipulation |
| 23 | `/api/settings` | GET, POST | Read/Write settings | **NONE** | None | 🔴 CRITICAL | Exposes bridge token, sets extension ID |
| 24 | `/api/state` | GET | Get full office state | **NONE** | None | 🔴 CRITICAL | Full state disclosure (all agents, orders, etc.) |
| 25 | `/api/brief` | POST | Generate daily brief | **NONE** | None | 🟡 MEDIUM | LLM generation |
| 26 | `/api/reflection` | POST | Generate weekly reflection | **NONE** | None | 🟡 MEDIUM | LLM generation |
| 27 | `/api/chat` | POST | Chat with agent | **NONE** | None | 🔴 CRITICAL | LLM calls, agent impersonation |
| 28 | `/api/health` | GET | Health check + model status | **NONE** | None | 🟢 LOW | Read-only, but exposes model config |
| 29 | `/api/debug-env` | GET | Debug env vars | **NONE** | None | 🔴 CRITICAL | **EXPOSES SECRET KEYS STATUS** |
| 30 | `/api/auth/login` | POST | Password login | **Password check** | None | 🟡 MEDIUM | Sets auth-token cookie (weak) |

---

## Current Auth Mechanisms Analysis

### 1. Middleware (`src/middleware.ts`)
- **Only protects non-API paths** (pages, not `/api/*`)
- Checks for `auth-token` cookie
- **All API routes explicitly ALLOWED** (line 10: `pathname.startsWith('/api/')`)
- Redirects to `/login` if no cookie

### 2. Login Endpoint (`/api/auth/login`)
- Single password check against `OWNER_PASSWORD` env (default: 'sultan')
- Sets `auth-token` cookie with value `'sultan-session-active'` (static!)
- No session management, no expiration validation, no rotation

### 3. Bridge Token (`getBridgeToken()` in `src/lib/db/index.ts:1069`)
- Returns `BRIDGE_TOKEN` env var if set and not default
- Falls back to stored setting `bridge_token`
- Generates random 24-byte hex if neither exists
- **Used by 4 bridge endpoints + inbox (with localhost fallback)**

### 4. Localhost Bypass (`isLocalRequest()` in `/api/inbox/route.ts`)
- Checks `host` header for `localhost:` or `127.0.0.1:`
- **TRIVIAL TO SPOOF** - Host header is client-controlled
- Used as OR condition with bridge token

### 5. Critical Vulnerabilities Found

| Vulnerability | Location | Severity |
|---------------|----------|----------|
| Bridge token exposed via `/api/bridge/config` | Line 13: `token: getBridgeToken()` | 🔴 CRITICAL |
| Debug endpoint exposes secret status | `/api/debug-env` | 🔴 CRITICAL |
| All 21 non-bridge API routes have ZERO auth | All routes above | 🔴 CRITICAL |
| Static session cookie value | `/api/auth/login` line 13 | 🔴 CRITICAL |
| Localhost spoofable bypass | `/api/inbox` line 8-10 | 🟡 HIGH |
| No authorization (role/permission checks) | All routes | 🔴 CRITICAL |
| Agent impersonation possible | `/api/agents/[id]/chat`, `/api/discussions/[id]/messages` | 🔴 CRITICAL |

---

## Agent Identity Landscape (Multiple Definitions)

| Source | Location | IDs Defined |
|--------|----------|-------------|
| Database (canonical) | `agents_v2` table | Dynamic, created via API |
| Personas (seed) | `src/lib/agents/personas.ts` | `ops`, `sultan` + 4 PERSONAS |
| Team Members | `src/lib/team.ts` | `agent-nour`, `agent-khalifa`, `agent-zein`, `agent-momen` |
| Autonomous | `src/lib/ai/autonomous.ts` | `STAFF_AGENT_IDS` array |
| Types | `src/lib/types.ts` | `AgentPermissions` interface (7 perms) |

**Current Permission Set (7 permissions):**
1. `canReadInbox`
2. `canCreateTasks`
3. `canPrepareInjection`
4. `canInject`
5. `canSendExternal`
6. `canApprove`
7. `canManageAgents`

**Required: Minimum 11 distinct permissions**

---

## Risk Classification Legend

- 🔴 **CRITICAL** - Direct write/execution capability, no auth, high impact
- 🟡 **MEDIUM** - Read access or limited write, info disclosure
- 🟢 **LOW** - Read-only, low sensitivity

---

## Next Steps (Phase B)

1. **Design centralized auth middleware** with fail-closed behavior
2. **Define Permission Matrix** with ≥11 permissions mapped to routes
3. **Create Canonical Agent Identity** adapter for legacy compatibility
4. **Implement session validation** (not just cookie presence)
5. **Remove/protect debug endpoints** in production

---

## Files to Create/Modify in Phase B

| File | Purpose |
|------|---------|
| `src/lib/auth/index.ts` | Centralized auth utilities |
| `src/lib/auth/middleware.ts` | Auth middleware with fail-closed |
| `src/lib/auth/permissions.ts` | Permission matrix & checks |
| `src/lib/auth/identity.ts` | Canonical agent ID resolver |
| `src/middleware.ts` | Updated to protect API routes |
| `src/app/api/auth/verify/route.ts` | Session verification endpoint |