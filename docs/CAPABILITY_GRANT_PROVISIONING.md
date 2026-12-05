# Capability Grant Provisioning Runbook

The active Stage 8 capability model uses owner-managed, scoped grants. No agent receives a grant automatically. A grant must include an exact resource scope, reason, and expiry (maximum 90 days). Global wildcard `*` is rejected.

## Deployment

1. Back up the target database and verify the backup.
2. Deploy code and apply `0011_auth_rate_limits.sql` followed by `0012_capability_grants.sql` using the approved migration procedure.
3. Confirm both migrations are journaled as applied.
4. Confirm the owner can authenticate and manage grants.
5. Do not enable agent-originated actions until least-privilege grants are provisioned.

This runbook does not execute migrations or modify production data.

## Grant issuance

1. Sign in as owner and open `/capabilities`.
2. Select the canonical agent and the minimum capability required.
3. Use an exact resource scope. Automatic approval must use `orders/<order-id>/auto-approve`; ERP Bridge queueing uses `bridge.jobs/erp_inject`.
4. Set the shortest practical expiry and record the business reason and affected work item.
5. Verify the grant in the history and revoke it when no longer required.

## Automatic approval policy

A high confidence score is not authority. Automatic approval requires the order's explicit `autoApprove` flag, passing quality gates, and a valid `orders.auto_approve` grant for that exact order. ERP queueing additionally requires a separate Bridge injection grant. If any condition fails, the order must remain in human review.

## Limitations and incident response

- `audit_log_v2` is an application audit table, not a tamper-evident ledger.
- A generic risk-based approval broker remains open.
- The autonomous worker is not a general-purpose tool executor; do not expose network, filesystem, or subprocess tools without broker-level SSRF/path/resource/timeout/approval controls.
- Preserve audit history. Revoke affected grants, review order and Bridge history, rotate Bridge credentials if exposed, and record the incident.
- Do not drop grant tables or rewrite migration history during rollback. Disable automation at the deployment boundary and use the approved application rollback process.
