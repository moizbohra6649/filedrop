import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

/** POST /api/payments/confirm — submit a manual transaction reference */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const orderId = (body?.orderId ?? "").toString();
  const txnRef = (body?.txnRef ?? "").toString().trim().slice(0, 120);
  if (!orderId || !txnRef) {
    return NextResponse.json({ error: "Order ID and transaction reference are required." }, { status: 400 });
  }

  const order = await db.paymentOrder.findUnique({ where: { id: orderId } });
  if (!order || order.userId !== user.id) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  if (order.status !== "PENDING") {
    return NextResponse.json({ error: `This order is already ${order.status}.` }, { status: 400 });
  }

  const updated = await db.paymentOrder.update({
    where: { id: orderId },
    data: { txnRef, note: "Awaiting admin approval" },
  });
  return NextResponse.json({ order: updated });
}
