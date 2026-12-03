import { NextRequest, NextResponse } from "next/server";
import { clearCookie } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearCookie(req));
  return res;
}
