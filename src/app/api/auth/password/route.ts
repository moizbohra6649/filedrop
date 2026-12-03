import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

/** POST /api/auth/password — change my password. body { currentPassword, newPassword } */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const current = (body?.currentPassword ?? "").toString();
  const next = (body?.newPassword ?? "").toString();

  if (!current || !next) {
    return NextResponse.json({ error: "Enter your current and new password." }, { status: 400 });
  }
  if (next.length < 6) {
    return NextResponse.json({ error: "New password must be at least 6 characters." }, { status: 400 });
  }
  if (next.length > 200) return NextResponse.json({ error: "New password is too long." }, { status: 400 });

  const ok = await bcrypt.compare(current, user.password);
  if (!ok) return NextResponse.json({ error: "Your current password is not correct." }, { status: 400 });
  if (current === next) {
    return NextResponse.json({ error: "The new password must be different." }, { status: 400 });
  }

  await db.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(next, 10) } });
  return NextResponse.json({ ok: true });
}
