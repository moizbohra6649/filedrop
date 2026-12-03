import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureSeed } from "@/lib/seed";

/** GET /api/plans — public active pricing plans */
export async function GET() {
  await ensureSeed();
  const plans = await db.plan.findMany({
    where: { isActive: true },
    orderBy: { order: "asc" },
  });
  return NextResponse.json({
    plans: plans.map((p) => ({
      ...p,
      featureList: JSON.parse(p.features || "[]") as string[],
    })),
  });
}
