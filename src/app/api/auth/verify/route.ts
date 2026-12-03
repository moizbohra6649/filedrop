import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { publicUser } from "@/lib/auth";
import { ensureSeed } from "@/lib/seed";

/** POST /api/auth/verify — verify an email verification token */
export async function POST(req: NextRequest) {
  await ensureSeed();
  try {
    const body = await req.json();
    const token = (body?.token ?? "").toString().trim();
    if (!token) {
      return NextResponse.json({ error: "Verification token missing." }, { status: 400 });
    }

    const user = await db.user.findFirst({ where: { verifyToken: token } });
    if (!user) {
      return NextResponse.json({ error: "This verification link is invalid or was already used." }, { status: 404 });
    }

    await db.user.update({
      where: { id: user.id },
      data: { emailVerified: true, verifyToken: null },
    });

    return NextResponse.json({ ok: true, email: user.email });
  } catch (err) {
    console.error("verify error", err);
    return NextResponse.json({ error: "Verification failed. Please try again." }, { status: 500 });
  }
}
