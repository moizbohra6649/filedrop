import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { authCookie, publicUser, signToken } from "@/lib/auth";
import { ensureSeed } from "@/lib/seed";

export async function POST(req: NextRequest) {
  await ensureSeed();
  try {
    const body = await req.json();
    const email = (body?.email ?? "").toString().trim().toLowerCase();
    const password = (body?.password ?? "").toString();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const user = await db.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (!user.emailVerified) {
      return NextResponse.json(
        { error: "Please verify your email first. The administrator can verify your account manually.", needsVerification: true },
        { status: 403 }
      );
    }

    let planName: string | null = null;
    if (user.planId) {
      const plan = await db.plan.findUnique({ where: { id: user.planId } });
      planName = plan?.name ?? null;
    }

    const token = signToken({ id: user.id, email: user.email, role: user.role });
    const res = NextResponse.json({ user: { ...publicUser(user), planName } });
    res.cookies.set(authCookie(token, req));
    return res;
  } catch (err) {
    console.error("login error", err);
    return NextResponse.json({ error: "Login failed. Please try again." }, { status: 500 });
  }
}
