import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { ensureSeed } from "@/lib/seed";
import { getSettings } from "@/lib/settings";
import { createRazorpayOrder } from "@/lib/razorpay";

/** GET /api/payments — my orders */
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const orders = await db.paymentOrder.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ orders });
}

/** POST /api/payments — create an upgrade order for a plan */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ensureSeed();

  const body = await req.json().catch(() => ({}));
  const planId = (body?.planId ?? "").toString();
  if (!planId) return NextResponse.json({ error: "Plan is required." }, { status: 400 });

  const plan = await db.plan.findUnique({ where: { id: planId } });
  if (!plan || !plan.isActive) {
    return NextResponse.json({ error: "This plan is not available." }, { status: 404 });
  }
  if (plan.price <= 0) {
    return NextResponse.json({ error: "This plan is free — no payment needed." }, { status: 400 });
  }
  if (user.planId === planId) {
    return NextResponse.json({ error: `You are already on the ${plan.name} plan.` }, { status: 400 });
  }

  const settings = await getSettings();
  const wantRazorpay = settings.paymentMode === "razorpay" && !!settings.razorpayKeyId && !!settings.razorpaySecret;

  if (wantRazorpay) {
    try {
      const rzp = await createRazorpayOrder(plan.price, plan.currency, `fd_${Date.now()}`);
      const order = await db.paymentOrder.create({
        data: {
          userId: user.id,
          planId: plan.id,
          planName: plan.name,
          amount: plan.price,
          currency: plan.currency,
          method: "RAZORPAY",
          status: "PENDING",
          razorpayOrderId: rzp.id,
        },
      });
      return NextResponse.json(
        {
          order,
          razorpay: {
            keyId: settings.razorpayKeyId,
            orderId: rzp.id,
            amount: rzp.amount,
            currency: rzp.currency,
          },
        },
        { status: 201 }
      );
    } catch (err) {
      console.error("razorpay order failed, falling back to manual", err);
    }
  }

  // Manual mode — admin approves the payment after user submits a reference
  const order = await db.paymentOrder.create({
    data: {
      userId: user.id,
      planId: plan.id,
      planName: plan.name,
      amount: plan.price,
      currency: plan.currency,
      method: "MANUAL",
      status: "PENDING",
    },
  });
  return NextResponse.json({ order, manual: true }, { status: 201 });
}
