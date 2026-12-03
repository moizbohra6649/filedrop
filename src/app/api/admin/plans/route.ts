import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

type PlanInput = {
  name?: string;
  price?: number;
  currency?: string;
  period?: string;
  features?: string[];
  badge?: string | null;
  isActive?: boolean;
  order?: number;
};

function parsePlan(body: PlanInput) {
  const name = (body?.name ?? "").toString().trim();
  const features = Array.isArray(body?.features)
    ? (body.features as unknown[]).map((f) => String(f).trim()).filter(Boolean)
    : [];
  return {
    name,
    price: Number(body?.price) || 0,
    currency: (body?.currency ?? "INR").toString(),
    period: (body?.period ?? "month").toString(),
    features: JSON.stringify(features),
    badge: body?.badge ? String(body.badge) : null,
    isActive: body?.isActive === undefined ? true : !!body.isActive,
    order: Number.isFinite(Number(body?.order)) ? Number(body.order) : 0,
  };
}

/** GET /api/admin/plans — all plans including inactive */
export async function GET(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const plans = await db.plan.findMany({ orderBy: { order: "asc" } });
  return NextResponse.json({
    plans: plans.map((p) => ({ ...p, featureList: JSON.parse(p.features || "[]") as string[] })),
  });
}

/** POST /api/admin/plans — create plan */
export async function POST(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const data = parsePlan(body);
  if (!data.name) return NextResponse.json({ error: "Plan name is required." }, { status: 400 });

  const plan = await db.plan.create({ data });
  return NextResponse.json(
    { plan: { ...plan, featureList: JSON.parse(plan.features || "[]") as string[] } },
    { status: 201 }
  );
}
