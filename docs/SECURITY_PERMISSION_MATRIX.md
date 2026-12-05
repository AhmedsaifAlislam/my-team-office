# Stage 8 — API Permission and Capability Matrix

This matrix records the server-side gates reviewed in the Stage 8 governance branch. A role permission and a capability grant are separate checks: for agent principals, both must pass where a capability is listed. Owner/system bypasses are explicit and audited by the capability helper. Machine tokens are separate service principals and are not interchangeable with user sessions.

## Authentication and service boundaries

| Route | Method | Role/service gate | Capability / scope | Notes |
|---|---|---|---|---|
| `/api/auth/login` | POST | Login flow + persistent rate limit | — | Rate-limit migration 0011 must be applied; proxy trust remains a deployment check |
| `/api/auth/logout` | POST | Session logout | — | Idempotent session termination |
| `/api/auth/verify` | GET | Token/session verification | — | Public verification endpoint; returns authentication state only |
| `/api/health` | GET | Public | — | Health response only |
| `/api/governance/capabilities` | GET, POST | Fresh `CAN_MANAGE_AGENTS` + owner/system | — | List and grant scoped capabilities |
| `/api/governance/capabilities/[id]` | DELETE | Fresh `CAN_MANAGE_AGENTS` + owner/system | — | Revoke capability; audit event written |
| `/api/debug-env` | GET | Owner-only | — | Returns environment presence/metadata, not secret values |
| `/api/chat` | GET, POST | Deprecated endpoint | — | Always returns HTTP 410 |
| `/api/bridge/config` | GET, POST | Fresh `CAN_MANAGE_SETTINGS` + owner/system | — | Bridge token retrieval and configuration are owner/system-only |
| `/api/bridge/jobs` | GET | Valid Bridge token OR fresh `CAN_MANAGE_BRIDGE` | `bridge.jobs.read` / `bridge.jobs/{type}` | Bridge token acts as canonical `ops` agent and still needs an active grant |
| `/api/bridge/jobs/[id]/claim` | POST | Valid Bridge token OR fresh `CAN_MANAGE_BRIDGE` | `bridge.jobs.write` / `bridge.jobs/{type}` | Claim is conditional on pending state |
| `/api/bridge/jobs/[id]/result` | POST | Valid Bridge token OR fresh `CAN_MANAGE_BRIDGE` | `bridge.jobs.write` / `bridge.jobs/{type}` | Requires claimed job; completion update is conditional |
| `/api/inbox` | GET | Fresh `CAN_READ_INBOX` | — | Protected inbox read |
| `/api/inbox` | POST | Valid Bridge token OR fresh `CAN_MANAGE_BRIDGE` | `inbox.write` / `inbox/items` | Agent-side ingestion requires a grant |

## Workforce, chat, and discussions

| Route | Method | Role gate | Capability / scope | Notes |
|---|---|---|---|---|
| `/api/agents` | GET | Fresh `CAN_READ_STATE` | — | Directory read |
| `/api/agents` | POST | Fresh `CAN_MANAGE_AGENTS` | `agents.manage` / `agents/*` | Agent creation and desk allocation |
| `/api/agents/activities` | GET | `CAN_READ_STATE` + canonical activity scope | Fresh `CAN_MANAGE_AGENTS` for cross-agent reads | Agent defaults to own activity |
| `/api/agents/[id]/chat` | POST | Fresh `CAN_MANAGE_DISCUSSIONS` | `chat.respond` / `agents/{id}` | Direct-chat actor/target identity is checked |
| `/api/agents/[id]/windows` | GET | `CAN_READ_STATE` + own/manager scope | `windows.read` / `agents/{id}/windows` | Cross-agent reads require fresh manager permission |
| `/api/agents/[id]/windows` | PUT | Fresh `CAN_MANAGE_AGENTS` | `windows.manage` / `agents/{id}/windows` | Preference write |
| `/api/messages` | GET | Fresh `CAN_READ_STATE` + channel membership | `chat.read` / `channels/{id}` | Private channels remain participant-scoped |
| `/api/messages` | POST | Fresh `CAN_MANAGE_DISCUSSIONS` + channel membership | `chat.respond` / `channels/{id}` | Sender identity is canonicalized |
| `/api/discussions` | GET | Fresh `CAN_READ_STATE` | `discussions.read` / `discussions/*` | List access |
| `/api/discussions` | POST | Fresh `CAN_MANAGE_DISCUSSIONS` | `discussions.manage` / `discussions/*` | Discussion creation |
| `/api/discussions/[id]` | GET | Fresh `CAN_READ_STATE` + participant scope | `discussions.read` / `discussions/{id}` | Participant or owner/system |
| `/api/discussions/[id]/messages` | POST | Fresh `CAN_MANAGE_DISCUSSIONS` + participant scope | `discussions.manage` / `discussions/{id}` | Message and activity writes are transactional |

## Tasks, memory, proposals, and approvals

| Route | Method | Role gate | Capability / scope | Notes |
|---|---|---|---|---|
| `/api/tasks` | GET | Fresh `CAN_READ_STATE` + task ownership/manager scope | `tasks.read` / `tasks/*` | Manager check is awaited before broad listing |
| `/api/tasks` | POST | Fresh `CAN_CREATE_TASKS` | `tasks.write` / `tasks/*` | Assignment is separately manager/own-agent constrained |
| `/api/tasks/[id]` | GET | Fresh `CAN_READ_STATE` + task ownership/manager scope | `tasks.read` / `tasks/{id}` | |
| `/api/tasks/[id]` | PATCH | Fresh `CAN_READ_STATE` + task ownership/manager scope | `tasks.write` / `tasks/{id}` | Field and lifecycle transitions validated |
| `/api/tasks/[id]` | DELETE | Fresh `CAN_CREATE_TASKS` + task ownership/manager scope | `tasks.write` / `tasks/{id}` | Soft archive |
| `/api/memories` | GET | Fresh `CAN_READ_STATE` + private owner scope | `memory.read` / `memory/private` | Agent can read own private memory only |
| `/api/memories` | POST | Fresh `CAN_READ_STATE` + private owner scope | `memory.write` / `memory/private` | |
| `/api/memories/[id]` | GET | Fresh `CAN_READ_STATE` + private owner scope | `memory.read` / `memory/{id}` | |
| `/api/memories/[id]` | PATCH, DELETE | Fresh `CAN_READ_STATE` + private owner scope | `memory.write` / `memory/{id}` | Update/archive is audited |
| `/api/proposals` | GET | Fresh `CAN_READ_STATE` | — | |
| `/api/proposals` | POST | Fresh `CAN_MANAGE_PROPOSALS` | `proposals.create` / `proposals/*` | |
| `/api/proposals` | PATCH | Fresh `CAN_APPROVE` | `proposals.approve` / `proposals/*` | Only pending proposals can transition |
| `/api/proposals/[id]` | PATCH | Fresh `CAN_APPROVE` | `proposals.approve` / `proposals/*` | Proposal approval and task conversion are atomic |
| `/api/approvals/[id]` | POST | Fresh `CAN_APPROVE` | `orders.approve` / `orders/{orderId}/approve` | Only `order_review` and `erp_injection` approvals with an order ID are supported; unknown targets fail closed; pending-only transition |
| `/api/orders/[orderId]` | PATCH | Fresh `CAN_INJECT` | `orders.auto_approve` / `orders/auto-approve` | Controls auto-approval setting |
| `/api/inject` | POST | Fresh `CAN_INJECT` | Agent: `bridge.jobs.write` / `bridge.jobs/erp_inject` | Pipeline separately requires order status approved |

## Runtime, settings, and system operations

| Route | Method | Role/service gate | Capability / scope | Notes |
|---|---|---|---|---|
| `/api/brief` | POST | Fresh `CAN_TRIGGER_AUTONOMOUS` | `runtime.trigger` / `runtime/brief` | |
| `/api/process` | POST | Fresh `CAN_TRIGGER_AUTONOMOUS` | `runtime.trigger` / `runtime/process-inbox` | |
| `/api/reflection` | POST | Fresh `CAN_TRIGGER_AUTONOMOUS` | `runtime.trigger` / `runtime/reflection` | |
| `/api/agents/tick` | POST | Runtime worker token OR fresh `CAN_TRIGGER_AUTONOMOUS` | Agent: `runtime.trigger` / `runtime/schedule-tick` | |
| `/api/runtime/worker` | POST | Runtime worker token OR fresh `CAN_TRIGGER_AUTONOMOUS` | Agent: `runtime.trigger` / `runtime/worker` | |
| `/api/runtime/events` | GET | Fresh `CAN_TRIGGER_AUTONOMOUS` + owner/system | — | Runtime queue inspection |
| `/api/runtime/events/[id]/retry` | POST | Fresh `CAN_TRIGGER_AUTONOMOUS` + owner/system | — | Dead-letter retry audited |
| `/api/events` | GET | Fresh `CAN_READ_STATE` + own activity scope | Fresh `CAN_MANAGE_AGENTS` for cross-agent reads | |
| `/api/settings` | GET | Fresh `CAN_MANAGE_SETTINGS` + owner/system | — | Returns Bridge token; owner/system-only |
| `/api/settings` | POST | Fresh `CAN_MANAGE_SETTINGS` | `settings.manage` / `settings/*` | |
| `/api/state` | GET | Fresh `CAN_READ_STATE` | — | |
| `/api/windows` | GET | Fresh `CAN_READ_STATE` | `windows.read` / `windows/*` | User namespace is canonical |
| `/api/windows` | POST | Fresh `CAN_READ_STATE` | `windows.manage` / `windows/*` | User namespace is canonical |
| `/api/windows/[id]` | GET | Fresh `CAN_READ_STATE` | `windows.read` / `windows/{id}` | Owner-scoped |
| `/api/windows/[id]` | PATCH, DELETE | Fresh `CAN_READ_STATE` | `windows.manage` / `windows/{id}` | Owner-scoped |
| `/api/zones` | GET | Fresh `CAN_READ_STATE` | — | |
| `/api/zones` | PATCH | Fresh `CAN_MANAGE_AGENTS` | `agents.manage` / `agents/zones` | |
| `/api/system/backup` | GET, POST | Owner-only | — | Backup path and retention are server-controlled |

## Deployment and validation gates

1. Apply migrations 0011 and 0012 before deploying this branch.
2. Provision explicit, least-privilege grants with resource scope, reason, and expiry. There are intentionally no implicit agent grants; agent actions fail closed until provisioned.
3. Do not grant `*` as a resource scope. The grant API rejects the global wildcard; a single trailing prefix wildcard is supported.
4. Confirm trusted reverse-proxy behavior for login rate limiting before relying on client-IP headers.
5. The current audit records are application-level records, not a tamper-evident append-only ledger.
6. The autonomous worker does not yet expose a generic tool broker; if new internal tools are added, they must call the capability authorizer before execution.
7. Run the consolidated route/action, migration, concurrency, and browser test campaign only after all ten roadmap stages are implemented, as agreed.
