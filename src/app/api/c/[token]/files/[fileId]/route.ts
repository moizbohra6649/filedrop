import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isUnlocked, loadSharedCollection, sharedLinkError } from "@/lib/collections";
import { serveStoredFile } from "@/lib/serve";

type Ctx = { params: Promise<{ token: string; fileId: string }> };

/** GET /api/c/:token/files/:fileId — one file from a multi-file / folder link (?inline=1 = preview) */
export async function GET(req: NextRequest, ctx: Ctx) {
  const { token, fileId } = await ctx.params;
  const c = await loadSharedCollection(token);
  const err = sharedLinkError(c);
  if (err) return err;
  if (!isUnlocked(c!, req.nextUrl.searchParams.get("ut"))) {
    return NextResponse.json({ error: "Password required. Please unlock the link first." }, { status: 401 });
  }

  const item = c!.items.find((i) => i.file.id === fileId);
  if (!item) return NextResponse.json({ error: "File not found in this link." }, { status: 404 });

  const name = item.path.split("/").pop() || item.file.name;
  const served = serveStoredFile(req, { ...item.file, name }, req.nextUrl.searchParams.get("inline") === "1");
  if (!served) return NextResponse.json({ error: "File data is missing on disk." }, { status: 410 });

  if (served.countAsDownload) {
    await db.file.update({ where: { id: item.file.id }, data: { downloads: { increment: 1 } } });
  }
  return served.response;
}
