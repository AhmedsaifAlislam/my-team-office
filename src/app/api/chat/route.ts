import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: 'DEPRECATED_ENDPOINT',
      message: 'This endpoint is deprecated. Use /api/agents/[id]/chat instead.',
      migrationGuide: '/docs/chat-migration',
    },
    {
      status: 410,
      headers: {
        'X-Deprecated': 'Use /api/agents/[id]/chat',
        'X-Migration-Guide': '/docs/chat-migration',
      },
    }
  );
}

export async function GET() {
  return NextResponse.json(
    {
      ok: false,
      error: 'DEPRECATED_ENDPOINT',
      message: 'This endpoint is deprecated. Use /api/agents/[id]/chat instead.',
      migrationGuide: '/docs/chat-migration',
    },
    {
      status: 410,
      headers: {
        'X-Deprecated': 'Use /api/agents/[id]/chat',
        'X-Migration-Guide': '/docs/chat-migration',
      },
    }
  );
}