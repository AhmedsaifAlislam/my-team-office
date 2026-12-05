# Capability Grant Provisioning Runbook

## Purpose

This runbook describes how to enable agent-originated actions after deploying the Stage 8 capability-governance baseline. Capability grants are an additional authorization layer; they do not replace session authentication, role permissions, participant checks, or approval requirements.

## Default-deny behavior

- Agent-facing API actions require an explicit capability grant matching both the capability name and resource scope.
- No agent receives a grant automatically during migration or deployment.
- Owner and system principals use the existing administrative permission model; their capability override is recorded in `audit_log_v2`.
- Bridge credentials are machine authentication only. The browser bridge is mapped to canonical agent `ops` and must have the same explicit grants as an agent session.
- A grant with a missing expiry is not considered active. The management API requires an expiry no more than 90 days in the future.
- A global wildcard scope (`*`) is rejected. Use an exact resource identifier or a narrowly bounded trailing-prefix scope such as `bridge.jobs/erp*`.

## Deployment prerequisites

1. Take and verify a provider-side backup for remote libSQL, or a WAL-aware local SQLite backup for a local database.
2. Deploy the application code and apply migrations in order using the existing migration procedure:
   - `0011_auth_rate_limits.sql`
   - `0012_capability_grants.sql`
3. Confirm the migration journal records both migrations as applied.
4. Confirm the owner account can authenticate and has the current `CAN_MANAGE_AGENTS` permission.
5. Do not enable agent-originated operational workflows until their required grants have been provisioned.

Migrations are not run by this runbook. Production migration execution requires an explicit deployment/change window and the normal backup/rollback approval.

## Grant issuance procedure

1. Sign in as the owner.
2. Open **إدارة التفويضات** (`/capabilities`).
3. Select the canonical agent ID from the employee list.
4. Select only the capability required for the current work.
5. Enter an exact resource identifier whenever possible. Use a trailing-prefix wildcard only when multiple resources genuinely share one bounded namespace.
6. Set the shortest practical expiry. The API enforces a maximum of 90 days.
7. Record a reason that names the work item, operational purpose, and why the agent needs this authority.
8. Issue the grant and verify it appears in the grant history.
9. Revoke the grant immediately when the task ends, the agent's responsibility changes, or the grant is no longer needed.

## Least-privilege guidance

- Prefer read-only capabilities over write capabilities.
- Grant `orders.approve` only for the exact resource `orders/<order-id>/approve` when an agent must decide a pending order review or ERP-injection approval. This does not grant automatic approval.
- Grant `orders.auto_approve` only for the exact order resource `orders/<order-id>/auto-approve`; it is not a blanket permission. The order's own `autoApprove` flag and all quality gates must also pass.
- Do not grant broad `bridge.jobs.write`, `agents.manage`, or `settings.manage` scopes for routine work.
- Do not grant `network.http`, `filesystem.read`, `filesystem.write`, or `subprocess.exec` merely because they appear in the capability vocabulary. These are reserved for a future broker-enforced execution boundary; the presence of a capability name is not evidence that a safe tool implementation exists.
- For automatic approval, use the exact scope `orders/<order-id>/auto-approve`; for Bridge injection, use `bridge.jobs/erp_inject` only when that agent is responsible for the ERP queue.
- Use one grant per agent/capability/resource responsibility rather than a shared blanket grant.

## Revocation and incident response

1. Revoke the affected grant from `/capabilities`.
2. Preserve the corresponding audit records; do not edit or delete audit rows to hide the event.
3. Review the agent's recent activity and Bridge job history for the affected resource.
4. Rotate the Bridge token if machine credentials may have been exposed.
5. Record the incident, affected grant IDs, time window, and corrective action in the operational incident log.

## Current limitations

- The current audit table is an application audit log, not a tamper-evident or append-only ledger.
- The generic risk-based approval broker is not yet implemented.
- The autonomous worker currently runs scheduled agent summaries and durable event handlers; it is not yet a general-purpose tool executor. Do not treat `network.http`, filesystem, or subprocess capabilities as operationally enforced until a broker owns those actions.
- Automated concurrency, authorization, and grant-revocation tests are deferred to the final validation campaign.

## Rollback

Do not delete migration history or drop the capability-grant table as a rollback shortcut. If a deployment must be disabled, revoke active grants through the owner UI, disable agent-originated operations at the deployment boundary, and roll back application code only through the approved deployment procedure. Preserve the database and audit history.
