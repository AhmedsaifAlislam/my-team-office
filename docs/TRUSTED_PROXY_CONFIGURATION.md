# Trusted Proxy Configuration

## Why this is required

The owner login endpoint uses a persistent IP-based rate limit. Headers such as `x-forwarded-for` and `x-real-ip` are client-controlled unless a trusted edge proxy removes incoming copies and writes authoritative values.

MY TEAM therefore accepts client-IP headers only when the request also carries the configured shared proxy secret.

## Production configuration

1. Generate a random secret with at least 32 characters (prefer 32+ random bytes encoded as hex).
2. Set `TRUSTED_PROXY_SHARED_SECRET` in the application server environment. Do not prefix it with `NEXT_PUBLIC_`.
3. Configure the trusted reverse proxy to:
   - remove any client-supplied `x-myteam-proxy-secret` header;
   - set `x-myteam-proxy-secret` to the exact shared secret;
   - overwrite `x-real-ip` with the client address observed by the trusted proxy;
   - overwrite `x-forwarded-for` with the authoritative client address (do not append untrusted client-provided values).
4. Ensure the application origin is not directly reachable from the public internet, or otherwise restrict it to the trusted proxy network.
5. Keep the secret out of application logs, analytics, error responses, source control, and browser code.
6. Rotate the secret on suspected exposure; update proxy and application configuration together.

## Fail-closed behavior

In production, the login route returns `503 AUTH_CONFIGURATION_REQUIRED` if the shared proxy secret is absent or shorter than 32 characters. Requests without a matching proxy proof do not get to select their own rate-limit identity; they map to a single fallback bucket. This fallback is not a substitute for correctly configuring the proxy and can cause a shared lockout.

In development, untrusted client-IP headers are ignored. Local login attempts share a development fallback bucket.

## Deployment verification checklist

- [ ] The proxy overwrites, rather than appends, the proof and client-IP headers.
- [ ] A request with a forged client-supplied `x-forwarded-for` cannot change its rate-limit key.
- [ ] A request missing the proxy proof cannot select a rate-limit key.
- [ ] The application origin is reachable only through the trusted proxy.
- [ ] The secret is configured only server-side and is redacted from logs.
- [ ] Secret rotation is documented and can be performed without exposing it.

Do not mark finding F-055 resolved until the deployed proxy topology and these behaviors have been independently verified.
