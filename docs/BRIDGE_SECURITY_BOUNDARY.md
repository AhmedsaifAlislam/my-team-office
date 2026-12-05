# Bridge security boundary

## Allowed bridge operations
The server accepts only the explicit job types `erp_inject` and `maintenance_analyze`. The authorization helper independently enforces this allowlist before checking bridge-token or session capabilities. Read, claim, and result routes must continue to call that helper.

The browser extension is a mediator. It may contact only the configured local office origin `http://localhost:3000`; stored or externally supplied office URLs are normalized and rejected unless their origin exactly matches the allowlist. External messages are accepted only from that exact origin, not from prefix matches.

## Outbound network execution (SSRF)
There is no general-purpose network-fetch executor in this application. The `network.http` capability is not exposed or grantable. Do not add a fetch-by-URL tool until a broker validates schemes, resolves and pins DNS answers, rejects loopback/private/link-local/multicast/metadata addresses (including IPv4-mapped IPv6), revalidates redirects, limits response size/time, and records an approval/audit decision. URL string checks alone are not sufficient to prevent DNS rebinding.

## Filesystem execution (path traversal)
There is no general-purpose filesystem executor. The `filesystem.read` and `filesystem.write` capabilities are not exposed or grantable. Do not add arbitrary path reads/writes until a broker confines operations to an explicit workspace root, checks canonical real paths and symlinks, rejects traversal and device/proc paths, applies file-size and operation limits, and audits each operation. A simple `startsWith(root)` check is not sufficient.

## Process execution
The `subprocess.exec` capability is not exposed or grantable. No user-controlled shell command may be introduced through the bridge.

## Operational constraints
- Keep bridge job type allowlists at both route validation and authorization boundaries.
- Never return bridge tokens in job responses or log them.
- Keep extension host permissions minimal and aligned with the actual office origin.
- Revisit this document before adding any outbound network, filesystem, or subprocess executor.
