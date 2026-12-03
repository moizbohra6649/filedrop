import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { signShortToken } from "@/lib/auth";
import {
  COLLECTION_UNLOCK_TTL,
  loadSharedCollection,
  publicCollection,
  sharedLinkError,
} from "@/lib/collections";

type Ctx = { params: Promise<{ token: string }> };

/** POST /api/c/:token/unlock — check password, return the file list + 1-hour unlock token */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { token } = await ctx.params;
  const c = await loadSharedCollection(token);
  const err = sharedLinkError(c);
  if (err) return err;
  if (!c!.passwordHash) {
    return NextResponse.json({ error: "This link is not password protected." }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const password = (body?.password ?? "").toString();
  if (!password) return NextResponse.json({ error: "Please enter the password." }, { status: 400 });

  const match = await bcrypt.compare(password, c!.passwordHash);
  if (!match) {
    return NextResponse.json({ error: "Incorrect password. Please try again." }, { status: 401 });
  }

  const unlockToken = signShortToken({ cid: c!.id, st: c!.shareToken, purpose: "cdl" }, COLLECTION_UNLOCK_TTL);
  return NextResponse.json({ unlockToken, collection: publicCollection(c!, unlockToken) });
}
