import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSession } from '@/lib/auth/session';
import { SPECIAL_IDS } from '@/lib/auth/constants';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({})) as { password?: unknown };
    const providedPassword = typeof body.password === 'string' ? body.password : '';
    const ownerPassword = process.env.OWNER_PASSWORD;
    const sessionSecret = process.env.SESSION_SECRET;

    // Never ship a predictable fallback credential or silently use a weak JWT secret.
    if (
      !ownerPassword ||
      ownerPassword.length < 12 ||
      (process.env.NODE_ENV === 'production' && (!sessionSecret || sessionSecret.length < 32))
    ) {
      return NextResponse.json(
        { ok: false, error: 'AUTH_CONFIGURATION_REQUIRED' },
        { status: 503 },
      );
    }

    const provided = Buffer.from(providedPassword, 'utf8');
    const expected = Buffer.from(ownerPassword, 'utf8');
    const passwordMatches =
      provided.length === expected.length && timingSafeEqual(provided, expected);

    if (!passwordMatches) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const sessionToken = await createSession(SPECIAL_IDS.OWNER, 'owner');
    const response = NextResponse.json({
      success: true,
      user: { id: SPECIAL_IDS.OWNER, type: 'owner' },
    });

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
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
