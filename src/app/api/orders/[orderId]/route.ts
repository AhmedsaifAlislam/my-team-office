import { NextRequest, NextResponse } from "next/server";
import { getOrder, updateOrder } from "@/lib/db";
import { Order } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await params;
  const body = (await req.json().catch(() => ({}))) as Partial<Order>;

  const order = getOrder(orderId);
  if (!order) {
    return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
  }

  // Only allow updating specific fields
  const patch: Partial<Order> = {
    autoApprove: typeof body.autoApprove === "boolean" ? body.autoApprove : order.autoApprove,
    // Add other allowed fields here if needed
  };

  updateOrder(orderId, patch);
  const updated = getOrder(orderId);

  return NextResponse.json({ ok: true, order: updated });
}