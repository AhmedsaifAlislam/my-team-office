import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifySession } from '@/lib/auth/session';
import { 
  isPublicApiRoute, 
  isPublicPageRoute, 
  isStaticAsset, 
  isApiRoute 
} from '@/lib/auth/constants';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. ALWAYS allow static assets and Next.js internals
  if (isStaticAsset(pathname)) {
    return NextResponse.next();
  }

  // 2. ALWAYS allow public page routes (login, etc.)
  if (isPublicPageRoute(pathname)) {
    return NextResponse.next();
  }

  // 3. ALWAYS allow public API routes (login, basic health)
  if (isPublicApiRoute(pathname)) {
    return NextResponse.next();
  }

  // Bridge endpoints verify the database-backed bridge token themselves. Let only
  // this explicit allowlist reach those handlers without a browser JWT.
  const bridgeToken = request.headers.get('x-bridge-token');
  const bridgeRoute = pathname === '/api/inbox' ||
    pathname === '/api/bridge/jobs' ||
    pathname.startsWith('/api/bridge/jobs/');
  const isBridgeTokenRequest = isApiRoute(pathname) && Boolean(bridgeToken) && bridgeRoute;

  // 4. Verify a browser/JWT session where present. Bridge-only requests are
  // allowed through solely so the route can validate its DB-backed token.
  const session = await verifySession(request);

  if (!session) {
    if (isBridgeTokenRequest) return NextResponse.next();

    // API routes return 401, pages redirect to login
    if (isApiRoute(pathname)) {
      return NextResponse.json(
        { ok: false, error: 'Authentication required', code: 'UNAUTHENTICATED' },
        { status: 401 }
      );
    }

    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', pathname);
    return NextResponse.redirect(url);
  }

  // 5. Attach session to request headers for downstream route handlers
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-session-user', JSON.stringify({
    userId: session.userId,
    agentId: session.userId,
    userType: session.userType,
    permissions: session.permissions,
    role: session.role,
    issuedAt: session.issuedAt,
    expiresAt: session.expiresAt,
  }));
  requestHeaders.set('x-session-permissions', JSON.stringify(session.permissions));

  // 6. Continue with modified headers
  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder assets
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.svg$|.*\\.ico$).*)',
  ],
};