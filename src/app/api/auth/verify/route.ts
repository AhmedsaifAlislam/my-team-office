import { NextResponse } from 'next/server';
import { getSessionFromHeaders } from '@/lib/auth/session';

export async function GET(req: Request) {
  // The middleware has already verified the session and attached headers
  const session = getSessionFromHeaders(req as any);

  if (!session) {
    return NextResponse.json(
      { ok: false, authenticated: false, error: 'No valid session' },
      { status: 401 }
    );
  }

  return NextResponse.json({
    ok: true,
    authenticated: true,
    user: {
      id: session.userId,
      type: session.userType,
      role: session.role,
    },
    permissions: session.permissions,
    expiresAt: session.expiresAt,
  });
}