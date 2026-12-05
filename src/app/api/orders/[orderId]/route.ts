import { NextRequest, NextResponse } from "next/server";
import { getOrderById, updateOrder } from "@/db";
import { OrderV2 } from "@/db/schema/orders";
import { hasSessionCapability } from "@/lib/governance/capabilities";
import { requireFreshPermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_INJECT);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'orders.auto_approve', 'orders/auto-approve'))) {
    return NextResponse.json({ ok: false, error: 'AUTO_APPROVE_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  const { orderId } = await params;
  const body = (await req.json().catch(() => ({}))) as Partial<OrderV2>;

  const order = await getOrderById(orderId);
  if (!order) {
    return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
  }

  // Only allow updating specific fields
  const patch: Partial<OrderV2> = {
    autoApprove: typeof body.autoApprove === "boolean" ? body.autoApprove : order.autoApprove,
    // Add other allowed fields here if needed
  };

  await updateOrder(orderId, patch);
  const updated = await getOrderById(orderId);

  return NextResponse.json({ ok: true, order: updated });
}