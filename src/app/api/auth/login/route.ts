import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { authRateLimitsV2 } from '@/db/schema';
import { createSession } from '@/lib/auth/session';
import { SPECIAL_IDS } from '@/lib/auth/constants';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

function constantTimeSecretMatch(provided: string, expected: string): boolean {
  const left = Buffer.from(provided, 'utf8');
  const right = Buffer.from(expected, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Client-IP headers are untrusted unless an edge proxy proves that it set them.
 * The proxy must overwrite x-myteam-proxy-secret and the client-IP header.
 */
function getRateLimitKey(req: Request): string {
  const expectedProxySecret = process.env.TRUSTED_PROXY_SHARED_SECRET ?? '';
  const presentedProxySecret = req.headers.get('x-myteam-proxy-secret') ?? '';
  const trustedProxy = expectedProxySecret.length >= 32
    && constantTimeSecretMatch(presentedProxySecret, expectedProxySecret);

  if (process.env.NODE_ENV === 'production' && !trustedProxy) {
    // Do not let callers choose their own rate-limit identity via spoofed headers.
    return createHash('sha256').update('my-team:untrusted-proxy:global').digest('hex');
  }

  const forwarded = trustedProxy
    ? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    : null;
  const realIp = trustedProxy ? req.headers.get('x-real-ip')?.trim() : null;
  const address = realIp || forwarded || 'untrusted-client';
  return createHash('sha256').update(address).digest('hex');
}

function rateLimited(retryAfterSeconds: number) {
  return NextResponse.json(
    { ok: false, error: 'TOO_MANY_LOGIN_ATTEMPTS', retryAfterSeconds },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds), 'Cache-Control': 'no-store' } },
  );
}

async function recordFailedAttempt(keyHash: string) {
  const now = new Date();
  const nowIso = now.toISOString();
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(authRateLimitsV2)
      .where(eq(authRateLimitsV2.keyHash, keyHash)).limit(1);
    const inWindow = current && now.getTime() - new Date(current.windowStartedAt).getTime() < WINDOW_MS;
    const attempts = inWindow ? current.attempts + 1 : 1;
    const windowStartedAt = inWindow ? current.windowStartedAt : nowIso;
    const blockedUntil = attempts >= MAX_ATTEMPTS ? new Date(now.getTime() + LOCK_MS).toISOString() : null;

    if (current) {
      await tx.update(authRateLimitsV2).set({
        attempts,
        windowStartedAt,
        blockedUntil,
        updatedAt: nowIso,
      }).where(eq(authRateLimitsV2.keyHash, keyHash));
    } else {
      await tx.insert(authRateLimitsV2).values({
        keyHash,
        attempts,
        windowStartedAt,
        blockedUntil,
        updatedAt: nowIso,
      });
    }
    return { attempts, blockedUntil };
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({})) as { password?: unknown };
    const providedPassword = typeof body.password === 'string' ? body.password : '';
    const ownerPassword = process.env.OWNER_PASSWORD;
    const sessionSecret = process.env.SESSION_SECRET;

    if (
      !ownerPassword ||
      ownerPassword.length < 12 ||
      ownerPassword.length > 256 ||
      (process.env.NODE_ENV === 'production' && (!sessionSecret || sessionSecret.length < 32)) ||
      (process.env.NODE_ENV === 'production' && (process.env.TRUSTED_PROXY_SHARED_SECRET?.length ?? 0) < 32)
    ) {
      return NextResponse.json(
        { ok: false, error: 'AUTH_CONFIGURATION_REQUIRED' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (providedPassword.length > 256) {
      return NextResponse.json({ ok: false, error: 'INVALID_CREDENTIALS' }, { status: 401 });
    }

    const keyHash = getRateLimitKey(req);
    const now = new Date();
    const [limit] = await db.select().from(authRateLimitsV2)
      .where(eq(authRateLimitsV2.keyHash, keyHash)).limit(1);
    if (limit?.blockedUntil && new Date(limit.blockedUntil).getTime() > now.getTime()) {
      const retryAfter = Math.max(1, Math.ceil((new Date(limit.blockedUntil).getTime() - now.getTime()) / 1000));
      return rateLimited(retryAfter);
    }

    const provided = Buffer.from(providedPassword, 'utf8');
    const expected = Buffer.from(ownerPassword, 'utf8');
    const passwordMatches = provided.length === expected.length && timingSafeEqual(provided, expected);

    if (!passwordMatches) {
      const failure = await recordFailedAttempt(keyHash);
      if (failure.blockedUntil) return rateLimited(LOCK_MS / 1000);
      return NextResponse.json({ ok: false, error: 'INVALID_CREDENTIALS' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }

    await db.delete(authRateLimitsV2).where(eq(authRateLimitsV2.keyHash, keyHash));
    const sessionToken = await createSession(SPECIAL_IDS.OWNER, 'owner');
    const response = NextResponse.json({
      success: true,
      user: { id: SPECIAL_IDS.OWNER, type: 'owner' },
    }, { headers: { 'Cache-Control': 'no-store' } });

    response.cookies.set('auth-session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7,
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('[auth/login] Error:', error);
    return NextResponse.json({ ok: false, error: 'Internal Server Error' }, { status: 500 });
  }
}
