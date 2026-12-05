# Audit hash-chain operations

The application audit log uses an append-only hash chain for new records.

## Write path
- Application writes must go through `appendAuditRecord` (or the compatibility wrappers `addAuditLog` / `addAudit`).
- Each chained record includes a monotonically increasing `chain_sequence`, the prior record's SHA-256 hash, and its own SHA-256 hash.
- A unique index on `previous_hash` prevents two committed records from silently extending the same chain head.
- Capability grant decisions and owner overrides use the same append path.

## Legacy records
Rows created before migration `0013_audit_hash_chain` remain readable but have NULL chain metadata. They are not retroactively represented as verified records. The new chain begins at sequence 1 with a fixed versioned genesis hash.

## Verification
An owner-only endpoint is available at `GET /api/governance/audit/verify`.
- HTTP 200 means the stored chain is internally consistent.
- HTTP 409 means a sequence gap, previous-hash mismatch, or entry-hash mismatch was found.
- The response identifies the first failing record; it does not expose audit payloads.

## Security boundary and limitation
The chain detects edits to chained records, missing interior records, reordering, and competing successors. A database administrator who can rewrite the entire database can also truncate the chain tail and recompute hashes. For protection against privileged database replacement or tail truncation, periodically export and sign the current `headHash` outside the database (for example, in deployment-controlled immutable storage). This external anchoring is not implemented by this change.

Do not log secrets, authentication tokens, raw request bodies, or credentials in audit details.
