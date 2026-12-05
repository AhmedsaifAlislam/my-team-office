import { NextResponse } from 'next/server';
import { createSession } from '@/lib/auth/session';
import { SPECIAL_IDS } from '@/lib/auth/constants';

export async function POST(req: Request) {
  try {
    const { password } = await req.json();
    const ownerPassword = process.env.OWNER_PASSWORD || 'sultan';

    if (password === ownerPassword) {
      // Create proper JWT session for owner
      const sessionToken = await createSession(
        SPECIAL_IDS.OWNER,  // 'owner'
        'owner'
      );

      const response = NextResponse.json({ 
        success: true, 
        user: { id: SPECIAL_IDS.OWNER, type: 'owner' }
      });

      // Set the session cookie
      response.cookies.set('auth-session', sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7, // 1 week
        path: '/',
      });

      return response;
    }

    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  } catch (error) {
    console.error('[auth/login] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}