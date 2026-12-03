import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

/** GET /api/admin/payments — all payment orders */
export async function GET(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const orders = await db.paymentOrder.findMany({
    orderBy: { createdAt: "desc" },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  return NextResponse.json({
    orders: orders.map((o) => ({
      id: o.id,
      planName: o.planName,
      amount: o.amount,
      currency: o.currency,
      status: o.status,
      method: o.method,
      txnRef: o.txnRef,
      razorpayOrderId: o.razorpayOrderId,
      razorpayPaymentId: o.razorpayPaymentId,
      note: o.note,
      createdAt: o.createdAt,
      user: o.user ? { id: o.user.id, name: o.user.name, email: o.user.email } : null,
    })),
  });
}
