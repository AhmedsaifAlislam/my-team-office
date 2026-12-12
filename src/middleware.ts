import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyRequestSession } from '@/lib/auth/session';
import {
  isPublicApiRoute,
  isPublicPageRoute,
  isStaticAsset,
  isApiRoute,
} from '@/lib/auth/constants';

function resolveCorrelationId(request: NextRequest): string {
  const incoming = request.headers.get('x-correlation-id')?.trim() ?? '';
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(incoming)
    ? incoming
    : crypto.randomUUID();
}

function continueWithHeaders(request: NextRequest, correlationId: string, extra?: Record<string, string>) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-correlation-id', correlationId);
  for (const [key, value] of Object.entries(extra ?? {})) requestHeaders.set(key, value);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('x-correlation-id', correlationId);
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const correlationId = resolveCorrelationId(request);

  // Static/public paths bypass authentication but still receive a correlation ID.
  if (isStaticAsset(pathname) || isPublicApiRoute(pathname)) {
    return continueWithHeaders(request, correlationId);
  }

  // Check if this is the login page
  const isLoginPage = pathname === '/login';

  // Fail closed: verify a session for every other route.
  const result = await verifyRequestSession(request, true);
  const session = result.valid && result.session ? result.session : null;

  if (!session) {
    // No session: if trying to access login page, allow it; otherwise redirect to login
    if (isLoginPage) {
      return continueWithHeaders(request, correlationId);
    }
    if (isApiRoute(pathname)) {
      const response = NextResponse.json(
        { ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' },
        { status: 401 },
      );
      response.headers.set('x-correlation-id', correlationId);
      return response;
    }

    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', pathname);
    const response = NextResponse.redirect(url);
    response.headers.set('x-correlation-id', correlationId);
    return response;
  }

  // Has session: if trying to access login page, redirect to home
  if (isLoginPage) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    const response = NextResponse.redirect(url);
    response.headers.set('x-correlation-id', correlationId);
    return response;
  }

  return continueWithHeaders(request, correlationId, {
    'x-session-user': JSON.stringify({
      userId: session.userId,
      userType: session.userType,
      role: session.role,
      issuedAt: session.issuedAt,
      expiresAt: session.expiresAt,
      permissions: session.permissions,
    }),
    'x-session-permissions': JSON.stringify(session.permissions),
  });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.svg$|.*\\.ico$).*)',
  ],
};
