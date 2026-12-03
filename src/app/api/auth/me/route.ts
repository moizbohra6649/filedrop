import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, publicUser } from "@/lib/auth";
import { ensureSeed } from "@/lib/seed";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  await ensureSeed();
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ user: null });

  // Attach current plan name for display
  let planName: string | null = null;
  if (user.planId) {
    const plan = await db.plan.findUnique({ where: { id: user.planId } });
    planName = plan?.name ?? null;
  }

  return NextResponse.json({ user: { ...publicUser(user), planName } });
}
