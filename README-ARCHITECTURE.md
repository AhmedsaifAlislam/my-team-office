# 🏗️ AI Staff Office - Core Infrastructure Architecture

Three foundational systems for autonomous multi-agent operation.

---

## 📁 File Overview

| File | Purpose | Lines |
|------|---------|-------|
| `context-retrieval.ts` | Triple-criteria context retrieval (Recency/Importance/Relevance) with 8K token budget & audit trail | ~550 |
| `handoff-protocol.ts` | Deadlock-proof handoff protocol with bounce counting, signed contracts, immutable audit log | ~650 |
| `capability-sandbox.ts` | Capability-based sandbox with manifest enforcement, quota management, tool adapters | ~750 |

---

## 🔗 System Integration Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
                        AGENT RUNTIME LAYER
└─────────────────────────────────────────────────────────────────────┘
                                    │
        ┌───────────────────────────┼───────────────────────────┐
        ▼                           ▼                           ▼
┌───────────────┐           ┌───────────────┐           ┌───────────────┐
│   Agent A     │           │   Agent B     │           │   Agent C     │
│  (Analyst)    │           │  (Developer)  │           │ (Marketing)   │
└───────┬───────┘           └───────┬───────┘           └───────┬───────┘
        │                           │                           │
        │  retrieve_context()       │  execute_handoff()        │  broker.execute()
        ▼                           ▼                           ▼
┌─────────────────────────────────────────────────────────────────────┐
                        CAPABILITY BROKER (Single Enforcement Point)
└─────────────────────────────────────────────────────────────────────┘
        │                           │                           │
        ▼                           ▼                           ▼
┌───────────────┐           ┌───────────────┐           ┌───────────────┐
│  Context DB   │           │  Handoff DB   │           │  Quota/Audit  │
│  (pgvector)   │           │  (PostgreSQL) │           │  (PostgreSQL) │
└───────────────┘           └───────────────┘           └───────────────┘
```

---

## 🎯 Design Decisions & Rationale

### 1. Context Retrieval (`context-retrieval.ts`)

**Why triple-criteria?**
- Pure recency → loses architectural decisions
- Pure importance → loses current task relevance
- Pure relevance → loses temporal context
- **Weighted combination** balances all three

**Why 8K token budget?**
- Leaves room for: system prompt (~2K), current task (~3K), response (~3K)
- Fits in 16K context window with 2x safety margin
- Prevents "context stuffing" attacks

**Why audit metadata?**
- Debugging: "Why was this chunk selected?"
- Compliance: Prove no sensitive data leaked
- Optimization: Tune weights based on actual usage

**Scaling considerations:**
- `LIMIT 200` candidate fetch → score in memory → select top-K
- For 100K+ chunks: add HNSW index, use `ivfflat` with `lists=1000`
- Pre-compute importance at write time (not query time)

---

### 2. Handoff Protocol (`handoff-protocol.ts`)

**Why bounce counter at 3?**
- 1 bounce: Normal clarification
- 2 bounces: Misalignment detected
- 3 bounces: **Deadlock** - escalate to human
- Configurable per task type via `maxBounces` in session

**Why signed contracts?**
- **Non-repudiation**: Both parties agree on scope
- **Immutability**: Contract hash in audit log
- **Verification**: Receiver can't claim "I didn't agree to this"

**Why immutable audit log with hash chaining?**
- Tamper-evident: Each entry hashes previous
- `previous_hash` + `current_hash` = blockchain-lite
- Detects: Deleted entries, modified entries, reordered entries

**Deadlock detection:**
```
Analyst → Developer: "Implement X"
Developer → Analyst: "Need clarification on Y"
Analyst → Developer: "Same description"  ← BOUNCE 1
Developer → Analyst: "Still unclear"      ← BOUNCE 2
Analyst → Developer: "Same description"  ← BOUNCE 3 → ESCALATE
```

---

### 3. Capability Sandbox (`capability-sandbox.ts`)

**Why manifest-based (not role-based)?**
- **Least privilege**: Each agent declares exactly what it needs
- **Auditable**: Manifest is registered, versioned, immutable
- **Composable**: Grants can be added without manifest change

**Why broker pattern (not library)?**
- **Single choke point**: All actions visible, loggable, interruptible
- **No trust**: Agents can't bypass by importing `fs` directly
- **Quotas**: Real-time enforcement at broker level

**Why tool adapters (not raw library access)?**
- `playwright` → Only `navigate`, `screenshot`, `click` allowed
- `python` → Script written to temp file, executed in subprocess with timeout
- `requests` → Domain allowlist enforced at broker, not in code

**SSRF Protection:**
- Private IP ranges blocked at network evaluator
- DNS rebinding mitigated by resolving once at request time
- `allowedNetworkDomains` uses suffix matching (`*.example.com`)

---

## 🗄️ Database Requirements

### PostgreSQL + pgvector (Required)
```sql
-- Enable extensions
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- For hash functions
```

### Tables Created
| System | Tables |
|--------|--------|
| Context | `context_chunks`, `retrieval_audit_log` |
| Handoff | `handoff_sessions`, `handoff_events`, `handoff_audit_log` |
| Sandbox | `agent_manifests`, `capability_grants`, `execution_audit_log`, `agent_quotas` |

### Indexes for Performance
```sql
-- Context: Vector + filters
CREATE INDEX ON context_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Handoff: Session lookups
CREATE INDEX ON handoff_sessions (handoff_id);
CREATE INDEX ON handoff_events (handoff_session_id, sequence_number);

-- Sandbox: Quota checks
CREATE INDEX ON agent_quotas (agent_id);
CREATE INDEX ON execution_audit_log (agent_id, timestamp DESC);
```

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install @supabase/supabase-js @langchain/openai zod uuid
npm install -D @types/node @types/uuid typescript
```

### 2. Environment Variables
```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-anon-key
OPENAI_API_KEY=sk-...
WORKSPACE_ROOT=/workspace
```

### 3. Initialize Systems
```typescript
import { ContextRetriever } from './context-retrieval';
import { HandoffBroker } from './handoff-protocol';
import { CapabilityBroker } from './capability-sandbox';

const retriever = new ContextRetriever(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
  process.env.OPENAI_API_KEY!
);

const handoffBroker = new HandoffBroker(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!
);

const capabilityBroker = new CapabilityBroker(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
  process.env.WORKSPACE_ROOT
);

// Register agents
await capabilityBroker.registerAgent(marketingManifest, 'admin-001');
handoffBroker.registerAgent('agent-dev-001', devCapability);
```

---

## ⚠️ Known Limitations & Future Work

### Context Retrieval
- [ ] Hybrid search: Combine vector + keyword (BM25) + graph traversal
- [ ] Incremental embedding updates for modified chunks
- [ ] Cross-session context sharing with access control

### Handoff Protocol
- [ ] Multi-party handoffs (A→B→C with joint contract)
- [ ] Automatic bounce reason categorization (ML-based)
- [ ] Human-in-the-loop UI for escalation review

### Capability Sandbox
- [ ] WASM-based isolation for subprocesses (stronger than OS process)
- [ ] Network egress proxy with request/response inspection
- [ ] Capability delegation (temporary grants for subtasks)
- [ ] Resource usage prediction (prevent OOM before it happens)

---

## 🧪 Testing Strategy

### Unit Tests (per system)
```typescript
// Context: Weight combinations
test('relevance=1.0 returns only semantic matches', async () => { ... });
test('importance=1.0 returns only architectural decisions', async () => { ... });

// Handoff: Bounce counting
test('3 bounces escalates to human', async () => { ... });
test('signed contract cannot be modified', async () => { ... });

// Sandbox: Path traversal
test('blocks ../../etc/passwd', async () => { ... });
test('blocks STRIPE_SECRET_KEY for marketing agent', async () => { ... });
```

### Integration Tests
- Full handoff cycle: Analyst → Dev → QA → Complete
- Context retrieval under load: 100 concurrent agents
- Quota exhaustion: Verify graceful degradation

### Chaos Tests
- Kill broker mid-execution → verify audit log consistency
- Network partition → verify handoff timeout behavior
- Manifest corruption → verify registration rejection

---

## 📊 Monitoring & Observability

### Key Metrics
| Metric | Target | Alert |
|--------|--------|-------|
| Context retrieval latency | < 200ms | > 500ms |
| Handoff completion rate | > 95% | < 90% |
| Capability denial rate | < 1% | > 5% |
| Quota exhaustion events | 0 | > 0 |
| Audit log integrity | 100% | < 100% |

### Dashboards
- **Context**: Token usage, cache hit rate, weight effectiveness
- **Handoff**: Bounce distribution, escalation rate, cycle time
- **Sandbox**: Resource utilization, denial reasons, tool usage

---

## 🔐 Security Considerations

1. **Manifest Immutability**: Once registered, cannot be modified (only new version)
2. **Audit Log Tamper-Evidence**: Hash chaining detects any modification
3. **Path Traversal**: Double normalization + workspace root enforcement
4. **SSRF**: Private IP blocking, DNS pinning, domain allowlist
5. **Secrets**: Environment variables masked in logs, never in audit
6. **Subprocess**: Command allowlist, argument validation, timeout enforcement

---

## 📝 License & Contribution

Internal use only. For questions, contact the platform team.

---

*Generated as part of AI Staff Office infrastructure - 三大核心系统完整实现*