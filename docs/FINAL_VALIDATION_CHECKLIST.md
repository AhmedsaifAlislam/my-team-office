# MY TEAM — Final Validation Checklist (Stages 1–10)

Execution policy: run this campaign only after the implementation candidate is pulled into a clean working copy. Record the exact commit SHA, command output, screenshots, environment, and database snapshot ID. Do not merge to main or release without explicit owner approval.

## 0. Environment and safety gate

- [ ] Record candidate branch and commit SHA.
- [ ] Use a clean clone/worktree and install from the lockfile.
- [ ] Use a disposable local SQLite database copied from a sanitized snapshot; never test migrations on production first.
- [ ] Confirm .env.local and all secrets are excluded from Git and logs.
- [ ] For remote libSQL/Turso, take a provider-side snapshot before migration and set DATABASE_BACKUP_CONFIRMED=true only for the approved test run.
- [ ] For Production migrations, require explicit owner approval and ALLOW_PRODUCTION_MIGRATIONS=true.
- [ ] Record deployment topology: single Node server, multi-instance, or serverless.

### Existing repository commands

Run on the disposable test copy:

    npm ci

Then, only against the disposable test database:

    $env:DATABASE_URL = "file:./data/validation-office.db"
    $env:DATABASE_PATH = "./data/validation-no-legacy.db"
    npm run db:migrate
    npx tsx scripts/seed-phase1.ts
    npm run typecheck
    npm run test:auth
    npm run build

The migration command also runs the legacy data-copy step. The example DATABASE_PATH intentionally points to a nonexistent test source so the run does not read your real local database. For legacy-copy validation, first create a sanitized copy and point DATABASE_PATH to that copy. The Phase 1 seed is required before test:auth because the identity test resolves the canonical operations agent from the database. Verify the copy/seed summary and inspect the target database before proceeding. Existing automated scripts cover typecheck, auth tests, build, and migrations; the remaining checks require targeted API/browser tests or manual verification.

## 1. Stage 1 — Database foundation and recovery

- [ ] Verify DATABASE_URL and legacy DATABASE_PATH resolution; prove they do not silently point to different files.
- [ ] Run migrations against an empty database and an existing legacy database.
- [ ] Verify legacy agents, desks, positions, settings, tasks, and messages are copied exactly once.
- [ ] Re-run migrations and confirm no duplicate rows or data loss.
- [ ] Verify malformed legacy rows are reported and do not crash the whole migration.
- [ ] Verify pre-migration backup and recovery from that snapshot.
- [ ] Confirm the app reads from the canonical DB after migration.

## 2. Stage 2 — Canonical data and activity events

- [ ] Create/update/delete canonical entities and verify the correct table is the source of truth.
- [ ] Confirm activity events are written transactionally with the mutation where required.
- [ ] Force a transaction failure and confirm neither mutation nor activity event partially commits.
- [ ] Confirm dashboard, employee profile, and activity feed read the same canonical event stream.
- [ ] Check event ordering, limits, duplicate prevention, and correlation IDs.
- [ ] Verify legacy adapters do not write to a competing data source.

## 3. Stage 3 — Office map, identity, and employee windows

- [ ] Verify every employee resolves to one canonical ID and opens the correct profile.
- [ ] Drag employees between zones/desks; confirm persisted coordinates after reload.
- [ ] Attempt desk collisions and out-of-bounds positions; confirm rejection or deterministic recovery.
- [ ] Create an employee and desk; force a failure between writes and confirm rollback.
- [ ] Verify Window Registry definitions render the matching data-backed components.
- [ ] Reorder, hide, show, collapse, and reset employee windows; reload and confirm persistence.
- [ ] Confirm unknown window IDs are rejected and another employee's preferences cannot be changed without manager authority.

## 4. Stage 4 — Task lifecycle and authorization

- [ ] Create tasks as owner, manager, and ordinary agent; verify assignee scope.
- [ ] Exercise every allowed status transition and reject forbidden transitions.
- [ ] Verify title, description, project, due date, priority, evidence, and next-action validation.
- [ ] Verify agents can only read/update tasks they own or are assigned unless manager authority exists.
- [ ] Verify archive is soft archive, not hard deletion.
- [ ] Simulate stale concurrent updates; expect HTTP 409 and no lost update.
- [ ] Confirm task mutation, activity event, and runtime outbox event commit atomically.
- [ ] Verify UI controls match server-side permissions and transitions.

## 5. Stage 5 — Chat and communication

- [ ] Test direct chat with every agent and confirm the correct canonical thread.
- [ ] Test team chat and private channels; verify membership boundaries for reads and writes.
- [ ] Confirm human messages render right and agent messages left in RTL.
- [ ] Verify message sequence under concurrent sends and refresh.
- [ ] Verify dock and full chat page show the same persisted conversation.
- [ ] Test empty, long, malformed, duplicate, and rapid repeated sends.
- [ ] Test polling/reconnect; confirm no duplicate messages or runaway requests.
- [ ] Verify fallback/degraded replies remain visible and do not corrupt threads.

## 6. Stage 6 — Memory governance and retrieval

- [ ] Verify private memories are readable only by the owning agent and authorized owner/system paths.
- [ ] Verify create, update, revision, soft-delete, expiry, and provenance.
- [ ] Confirm deleted and expired memories never enter retrieval context.
- [ ] Confirm duplicate handling and bounded retrieval limits.
- [ ] Inject prompt-like instructions into memory and verify they remain untrusted reference data.
- [ ] Confirm retrieval failures degrade chat safely and retrieval is separately timed.
- [ ] Verify memory content, secrets, and raw prompt text are not stored in request metrics.

## 7. Stage 7 — Runtime queue and autonomous execution

- [ ] Verify outbox events survive process restart and recover after lease expiry.
- [ ] Run two workers concurrently; confirm each job is claimed only once.
- [ ] Verify retry/backoff limits, dead-letter behavior, operator inspection, and audited retry.
- [ ] Simulate handler failure after claim and verify durable recovery behavior.
- [ ] Verify duplicate schedule ticks do not create duplicate work.
- [ ] Test internal and external scheduler/worker modes separately.
- [ ] Verify worker tokens are required, timing-safe, rotated, and never logged.
- [ ] Confirm queue depth, pending, processing, failed, and dead-letter counts are accurate.

## 8. Stage 8 — Security, capabilities, approvals, audit, and Bridge

### Authentication and trusted proxy
- [ ] Login succeeds with valid owner credentials and valid session secret.
- [ ] Invalid credentials are rate-limited after the configured threshold.
- [ ] Tampered/expired sessions are rejected; revoked permissions take effect on fresh-permission routes.
- [ ] In Production, missing/short TRUSTED_PROXY_SHARED_SECRET returns 503 AUTH_CONFIGURATION_REQUIRED.
- [ ] Trusted proxy overwrites x-myteam-proxy-secret, x-real-ip, and x-forwarded-for; it must not append client-supplied values.
- [ ] Spoofed forwarded headers without valid proxy proof always map to the fallback rate-limit bucket.
- [ ] Application origin is not publicly reachable except through the trusted proxy.
- [ ] Rotate the proxy secret in staging; verify old proof fails and new proof succeeds.

### Capability governance
- [ ] Exact resource-scope grants succeed only for the intended resource.
- [ ] Wrong resource, expired grant, revoked grant, unknown capability, and wildcard * grant are denied.
- [ ] Grant/revoke actions are owner-only and audited.
- [ ] Verify network.http, filesystem.read, filesystem.write, and subprocess.exec are not grantable and fail closed.
- [ ] Verify capability decisions produce chained audit records.

### Approval broker
- [ ] order_review requires orders.approve for the exact order ID.
- [ ] erp_injection is at least high risk; low/medium under-classification is rejected or escalated at creation.
- [ ] Unknown approval types and missing order IDs are denied.
- [ ] Apply migration 0015_approval_expiry; confirm existing rows and legacy approvals copied after migrations receive minimum risk and expiry.\n- [ ] Verify risk TTLs: low 7 days, medium 72 hours, high 24 hours, critical 4 hours.
- [ ] Verify explicit expiry cannot exceed the maximum TTL for its risk class.
- [ ] Expired approvals transition to expired and enqueue one deduplicated runtime event.
- [ ] Concurrent approve/reject requests produce exactly one successful pending-to-decision transition.
- [ ] Decision and runtime event commit atomically and share the approval correlation ID.
- [ ] Generic approval metadata updates cannot mutate status, risk, or expiry.

### Tamper-evident audit chain
- [ ] Apply migration 0013_audit_hash_chain; legacy rows remain readable but are not falsely reported as chained.
- [ ] Append records through all supported writers, including capability decisions and approval decisions.
- [ ] Owner-only GET /api/governance/audit/verify returns valid for an intact chain.
- [ ] Modify a chained record in a disposable DB; verifier returns 409 and identifies the first failed row.
- [ ] Delete an interior chained row; verifier detects a sequence gap.
- [ ] Attempt concurrent appends; bounded retry must produce a contiguous sequence with no fork or lost audit event.
- [ ] Non-owners receive 403 and the endpoint never returns audit payloads.
- [ ] Record the limitation: without external immutable head anchoring, privileged full-database replacement or tail truncation cannot be proven.

### Bridge boundary
- [ ] Only erp_inject and maintenance_analyze pass the authorization helper.
- [ ] Invalid/missing bridge token, wrong capability, wrong resource, and unknown job type are denied.
- [ ] Extension rejects non-allowlisted office origins and prefix-lookalike origins.
- [ ] A job can be claimed once; duplicate claim receives 409.
- [ ] Result callback requires claimed state; duplicate/unclaimed callback receives 409.
- [ ] ERP read-back matches expected order/serial/brand/model; mismatches never report verified success.
- [ ] Test maintenance-app ready/ack/result timeout and malformed messages.
- [ ] Arbitrary URL fetch, filesystem path access, and shell execution remain unavailable; SSRF/path traversal probes must be rejected because no general executor exists.
- [ ] Bridge token and payload secrets never appear in logs or analytics.

## 9. Stage 9 — Responsive UI, accessibility, and themes

Test at 375, 768, 1024, and 1440 px in current Chrome and at least one additional browser.

- [ ] Sidebar remains present at desktop widths and does not overlap workspace/header.
- [ ] Mobile drawer opens, initial focus moves inside, Tab/Shift+Tab remain trapped, Escape closes, and focus returns to trigger.
- [ ] Background surfaces are inert while drawer is open; body scroll is locked and restored.
- [ ] Drawer closes on route navigation and desktop resize.
- [ ] Backdrop is not keyboard-focusable; drawer has an accessible dialog name.
- [ ] Verify keyboard-only operation, visible focus, screen-reader labels, and touch targets.
- [ ] Verify chat composer, send button, dock, modal, and full-page chat at narrow widths.
- [ ] Verify no clipped content, hidden primary action, duplicate controls, or broken stacking context.
- [ ] Verify office map, employee cards, and window registry at each width.
- [ ] Toggle light/dark themes across main pages; confirm contrast, borders, status colors, and persisted preference.
- [ ] Verify RTL text direction and mixed Arabic/English identifiers.

## 10. Stage 10 — Observability, alerts, backup, and operations

### Metrics and alerts
- [ ] Apply migration 0014_request_metrics.
- [ ] Verify selected routes persist method, normalized route, status, duration, correlation ID, and timestamp.
- [ ] Verify Server-Timing reports handler duration and excludes telemetry-write time.
- [ ] Verify dynamic IDs normalize to bounded route labels; query strings and request bodies are not stored.
- [ ] Confirm chat metric covers full model round trip and memory retrieval is separately measured.
- [ ] Verify P50/P95, sample count, and 5xx error rate with known fixture data.
- [ ] Verify alerts for runtime dead letters, failed Bridge jobs, P95 > 2000 ms with at least 10 samples, and 5xx rate > 5% with at least 20 samples.
- [ ] Simulate metrics DB write failure; application responses must still succeed.
- [ ] Verify 30-day retention pruning and six-hour per-instance throttle.
- [ ] Confirm dashboard shows missing measurement coverage rather than fabricated zeroes.

### Backup and restore
- [ ] Owner-only local backup list and creation work; non-owner receives 403.
- [ ] Local snapshot is opened/queried after creation and reported verified.
- [ ] Backup file permissions are restricted where supported; list response does not disclose absolute paths.
- [ ] Retention keeps newest 10 snapshots.
- [ ] Remote DB configuration returns provider-snapshot-required response.
- [ ] Restore a snapshot to a temporary database first; verify schema, recent tasks, approvals, messages, runtime queue, and audit chain.
- [ ] Perform a controlled restore drill with app stopped, retain a pre-restore copy, then verify login, health, task/chat flows, Bridge state, and audit verification after restart.
- [ ] Document and test provider-managed backup/restore for remote libSQL/Turso separately.

### Integration and recovery
- [ ] Simulate Bridge result-handler failure after job completion and verify operator recovery; durable result-handler recovery is a known open item.
- [ ] Verify runtime/Bridge queue dashboards match actual DB state.
- [ ] Confirm logs carry correlation IDs and redact passwords, session tokens, bridge tokens, proxy secrets, and raw request bodies.
- [ ] Exercise deployment startup, shutdown, restart, migration, backup, and recovery runbooks.

## 11. Release acceptance gate

- [ ] All automated commands pass on the exact final SHA.
- [ ] All migrations pass on a disposable clone and a verified backup exists for the intended target.
- [ ] Critical API/security tests pass.
- [ ] Browser responsive/accessibility checks pass at all four widths.
- [ ] Bridge integration passes against staging systems with read-back verification.
- [ ] Restore drill succeeds.
- [ ] Every known open item is fixed or explicitly accepted by the owner with a visible risk note.
- [ ] Final roadmap statuses and evidence links are updated.
- [ ] Owner explicitly approves release.
- [ ] Only after explicit approval may the final integration candidate be merged/released to main.

## Known gaps that must not be silently marked passed

- External immutable anchoring of the audit-chain head is not implemented.
- Reverse-proxy deployment topology and spoofing/rotation checks require live environment evidence.
- Full API latency coverage and browser rendering/Core Web Vitals are not implemented.
- Alerts are visible in-app; external email/Slack/webhook delivery is not implemented.
- Remote database snapshots depend on the provider backup/export facility.
- Bridge result-handler durable retry/recovery after job status finalization remains open.
- No test, build, migration, browser, load, or restore-drill result is claimed by this checklist.
