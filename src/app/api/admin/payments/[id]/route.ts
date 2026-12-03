import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/admin/payments/:id — approve or reject a payment (manual settings power) */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const status = body?.status === "PAID" ? "PAID" : body?.status === "REJECTED" ? "REJECTED" : null;
  if (!status) return NextResponse.json({ error: "Invalid status." }, { status: 400 });

  const order = await db.paymentOrder.findUnique({ where: { id } });
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  const updated = await db.paymentOrder.update({
    where: { id },
    data: { status, note: status === "PAID" ? "Approved by admin" : "Rejected by admin" },
  });

  // Approving upgrades the user's plan
  if (status === "PAID") {
    await db.user.update({ where: { id: order.userId }, data: { planId: order.planId } });
  }

  return NextResponse.json({ order: updated });
}

/** DELETE /api/admin/payments/:id */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const order = await db.paymentOrder.delete({ where: { id } }).catch(() => null);
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
