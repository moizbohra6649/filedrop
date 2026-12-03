import { NextRequest, NextResponse } from "next/server";
import { loadSharedCollection, publicCollection, sharedLinkError } from "@/lib/collections";

type Ctx = { params: Promise<{ token: string }> };

/** GET /api/c/:token — public file list of a multi-file / folder link */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { token } = await ctx.params;
  const c = await loadSharedCollection(token);
  const err = sharedLinkError(c);
  if (err) return err;

  // Password-protected links reveal nothing until unlocked
  if (c!.passwordHash) return NextResponse.json({ requiresPassword: true });

  return NextResponse.json({ collection: publicCollection(c!) });
}
