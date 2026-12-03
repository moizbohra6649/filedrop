import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { serveStoredFile } from "@/lib/serve";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/files/:id/download — owner-only download (?inline=1 = preview); supports Range */
export async function GET(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  const file = await db.file.findUnique({ where: { id } });
  if (!file || (file.userId !== user.id && user.role !== "ADMIN")) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const served = serveStoredFile(req, file, req.nextUrl.searchParams.get("inline") === "1");
  if (!served) return NextResponse.json({ error: "File data is missing on disk." }, { status: 410 });
  return served.response;
}
