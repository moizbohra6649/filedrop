import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/admin/plans/:id — update plan */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));

  const data: Record<string, unknown> = {};
  if (typeof body?.name === "string" && body.name.trim()) data.name = body.name.trim();
  if (body?.price !== undefined) data.price = Number(body.price) || 0;
  if (typeof body?.currency === "string") data.currency = body.currency;
  if (typeof body?.period === "string") data.period = body.period;
  if (Array.isArray(body?.features)) {
    data.features = JSON.stringify((body.features as unknown[]).map((f) => String(f).trim()).filter(Boolean));
  }
  if (body?.badge !== undefined) data.badge = body.badge ? String(body.badge) : null;
  if (body?.isActive !== undefined) data.isActive = !!body.isActive;
  if (body?.order !== undefined) data.order = Number(body.order) || 0;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const plan = await db.plan.update({ where: { id }, data }).catch(() => null);
  if (!plan) return NextResponse.json({ error: "Plan not found." }, { status: 404 });
  return NextResponse.json({ plan: { ...plan, featureList: JSON.parse(plan.features || "[]") as string[] } });
}

/** DELETE /api/admin/plans/:id */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const existing = await db.plan.findUnique({ where: { id }, include: { _count: { select: { orders: true } } } });
  if (!existing) return NextResponse.json({ error: "Plan not found." }, { status: 404 });
  if (existing._count.orders > 0) {
    return NextResponse.json(
      { error: "This plan has payment orders, so it cannot be deleted. Hide it instead (turn off Active)." },
      { status: 409 }
    );
  }
  await db.plan.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
