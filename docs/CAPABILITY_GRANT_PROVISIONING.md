# Capability Grant Provisioning Runbook

## Purpose

This runbook covers the order-scoped capability model in the active SQLite/libSQL runtime. Grants are additional authorization controls; they do not replace authentication, role permissions, approval records, or the approved-order precondition.

## Default-deny rules

- No agent receives capability grants automatically.
- Every grant is bound to a canonical agent, one exact order resource, an expiry window, a maximum use count, and a written justification.
- Global and prefix wildcards are not supported by the order-capability API.
- The current manifest includes:
  - `bridge.erp.inject` — high risk; allows queueing ERP injection for one order.
  - `bridge.maintenance.analyze` — medium risk; allows sending one order's attachments to the maintenance service.
  - `orders.auto_approve` — high risk; allows the agent to approve one order automatically after the quality gates pass.
- ERP injection still requires the order to be in an approved state.
- The agent's role permissions and the grant must both allow the action.

## Deployment prerequisites

1. Take and verify a provider-side backup for remote libSQL, or a WAL-aware local SQLite backup for a local database.
2. Deploy the application code and apply migrations in order through the approved migration process:
   - `0011_auth_rate_limits.sql`
   - `0012_capability_grants.sql`
   - `0013_request_metrics.sql` (for the Stage 10 metrics branch)
3. Confirm the migration journal records each migration as applied.
4. Confirm the owner account can authenticate and has the current settings/agent-management permissions.
5. Do not enable automatic approvals or external actions until the required per-order grants are provisioned.

This runbook does not execute migrations or modify production data. Production migration execution requires a change window, verified backup, and explicit approval.

## Issuing a grant

1. Sign in as the owner and open **التفويضات** (`/capabilities`).
2. Select the canonical agent ID, normally the responsible agent for the order (for the current automated order pipeline, Sultan).
3. Select the narrow capability needed:
   - Use `bridge.maintenance.analyze` only when sending order attachments to the maintenance service.
   - Use `orders.auto_approve` only when the order may be approved without a human decision after its quality gates pass.
   - Use `bridge.erp.inject` only when the approved order may be queued for ERP injection.
4. Enter the exact resource `order:<internal-order-id>`. The API verifies that the order exists.
5. Set the shortest practical expiry (the API caps it at 30 days).
6. Set the smallest practical use count (1 by default; maximum 1000).
7. Record the operational reason and the expected action.
8. Issue the grant and verify the agent, capability, order, expiry, and use count in the grant history.

## Safe automatic-order sequence

For autonomous processing to approve and inject an order, all of the following must be true:

1. The order's `autoApprove` setting is explicitly enabled by an authorized owner.
2. The confidence, conflict, missing-field, and required-identifier checks pass.
3. Sultan has an active, unused `orders.auto_approve` grant for that exact order.
4. Sultan has an active, unused `bridge.erp.inject` grant for that exact order.
5. The order reaches the approved state before the injection job is queued.

If the auto-approval setting is disabled, the approval grant is missing/expired/revoked/exhausted, or any quality gate fails, the order must enter human review. A high confidence score by itself is not approval authority.

## Revocation and incident response

1. Revoke the affected grant immediately from `/capabilities`.
2. Preserve the audit history and grant record; do not edit or delete audit rows.
3. Review the order's approval history, activity records, and Bridge job history.
4. Rotate Bridge credentials if machine credentials may have been exposed.
5. Record the grant ID, affected order, time window, and corrective action in the incident log.

## Current limitations

- `audit_log_v2` is an application audit table, not a tamper-evident append-only ledger.
- The current approval flow is not yet a generic risk-based approval broker for all external effects.
- Maintenance capability consumption occurs before the external network call; a process failure may consume a use without successfully submitting the attachment. ERP grant consumption and job/order/audit writes are transactionally coupled.
- The current runtime worker is not a general-purpose tool executor. Network, filesystem, and subprocess tools must not be added outside a dedicated broker with SSRF, path, resource, and approval controls.
- Route/action matrix automation, proxy trust verification, concurrency tests, and final validation remain deferred.

## Rollback

Do not drop the capability table or rewrite migration history as a rollback shortcut. Revoke active grants, disable automated processing at the deployment boundary, and use the approved application rollback procedure. Preserve order data and audit history.
