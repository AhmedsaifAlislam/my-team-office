import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/permissions';

export async function GET(req: Request) {
  // Only owner can access debug environment info
  const auth = requireOwner(req as any);
  if (!auth.authorized) return auth.response!;

  return NextResponse.json({
    FREELLM_API_KEY: process.env.FREELLM_API_KEY ? 'SET' : 'NOT SET',
    FREELLM_API_KEY_length: process.env.FREELLM_API_KEY?.length ?? 0,
    FREELLM_BASE_URL: process.env.FREELLM_BASE_URL,
    FREE_LLM_API_KEY: process.env.FREE_LLM_API_KEY ? 'SET' : 'NOT SET',
    FREE_LLM_BASE_URL: process.env.FREE_LLM_BASE_URL,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY ? 'SET' : 'NOT SET',
  });
}