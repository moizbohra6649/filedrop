import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { verifyRazorpaySignature } from "@/lib/razorpay";

/** POST /api/payments/verify — verify Razorpay checkout signature and activate plan */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const orderId = (body?.orderId ?? "").toString();
  const razorpayOrderId = (body?.razorpay_order_id ?? "").toString();
  const razorpayPaymentId = (body?.razorpay_payment_id ?? "").toString();
  const razorpaySignature = (body?.razorpay_signature ?? "").toString();

  if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return NextResponse.json({ error: "Missing Razorpay payment details." }, { status: 400 });
  }

  const order = await db.paymentOrder.findUnique({ where: { id: orderId } });
  if (!order || order.userId !== user.id) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  if (order.status === "PAID") {
    return NextResponse.json({ ok: true, order });
  }

  const valid = await verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature);
  if (!valid) {
    await db.paymentOrder.update({
      where: { id: orderId },
      data: { status: "REJECTED", note: "Razorpay signature verification failed" },
    });
    return NextResponse.json({ error: "Payment signature verification failed." }, { status: 400 });
  }

  const updated = await db.paymentOrder.update({
    where: { id: orderId },
    data: {
      status: "PAID",
      razorpayPaymentId,
      note: "Verified via Razorpay",
    },
  });
  await db.user.update({ where: { id: user.id }, data: { planId: order.planId } });

  return NextResponse.json({ ok: true, order: updated });
}
