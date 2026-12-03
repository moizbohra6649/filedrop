import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyShortToken } from "@/lib/auth";
import { serveStoredFile } from "@/lib/serve";

type Ctx = { params: Promise<{ token: string }> };

/** GET /api/share/:token/download — public download (?inline=1 = preview); supports Range */
export async function GET(req: NextRequest, ctx: Ctx) {
  const { token } = await ctx.params;
  const file = await db.file.findUnique({ where: { shareToken: token } });

  if (!file) {
    return NextResponse.json({ error: "This link is invalid or the file was removed." }, { status: 404 });
  }
  if (!file.isPublic) {
    return NextResponse.json({ error: "Sharing is turned off for this file." }, { status: 403 });
  }
  if (file.expiresAt && file.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "This share link has expired." }, { status: 410 });
  }

  // Password-protected files need a valid unlock token
  if (file.passwordHash) {
    const ut = req.nextUrl.searchParams.get("ut") ?? "";
    const payload = ut
      ? verifyShortToken<{ fid: string; st: string; purpose: string }>(ut)
      : null;
    if (!payload || payload.purpose !== "dl" || payload.fid !== file.id || payload.st !== token) {
      return NextResponse.json({ error: "Password required. Please unlock the file first." }, { status: 401 });
    }
  }

  const served = serveStoredFile(req, file, req.nextUrl.searchParams.get("inline") === "1");
  if (!served) return NextResponse.json({ error: "File data is missing on disk." }, { status: 410 });

  if (served.countAsDownload) {
    await db.file.update({ where: { id: file.id }, data: { downloads: { increment: 1 } } });
  }
  return served.response;
}
