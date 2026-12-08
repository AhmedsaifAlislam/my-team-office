import { NextResponse } from 'next/server';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { reconcileDueOfficeMovements } from '@/lib/office/movement-reconciler';

export const dynamic = 'force-dynamic';

/**
 * Server-owned movement reconciler. The caller cannot submit a position or
 * claim arrival: only commands whose persisted ETA has elapsed are advanced.
 * Safe to retry; the conditional status update is the concurrency gate.
 */
export async function POST(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_AGENTS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'agents.manage', 'agents/movements'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const completed = await reconcileDueOfficeMovements(50);
    return NextResponse.json({ ok: true, processed: completed.length, movements: completed, processedAt: new Date().toISOString() }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('Office movement reconciliation failed:', error);
    return NextResponse.json({ error: 'تعذر تحديث حالات الحركة المستحقة' }, { status: 500 });
  }
}
