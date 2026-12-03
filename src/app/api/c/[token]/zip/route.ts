import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isUnlocked, loadSharedCollection, sharedLinkError } from "@/lib/collections";
import { zipResponse } from "@/lib/zip";

type Ctx = { params: Promise<{ token: string }> };

/** GET /api/c/:token/zip — "Download all": every file of the link in one ZIP (folder structure kept) */
export async function GET(req: NextRequest, ctx: Ctx) {
  const { token } = await ctx.params;
  const c = await loadSharedCollection(token);
  const err = sharedLinkError(c);
  if (err) return err;
  if (!isUnlocked(c!, req.nextUrl.searchParams.get("ut"))) {
    return NextResponse.json({ error: "Password required. Please unlock the link first." }, { status: 401 });
  }

  const res = await zipResponse(
    c!.items.map((i) => ({ path: i.path, storedName: i.file.storedName })),
    c!.name
  );
  if (!res) {
    return NextResponse.json({ error: "The files of this link are no longer available." }, { status: 410 });
  }

  await db.collection.update({ where: { id: c!.id }, data: { downloads: { increment: 1 } } });
  return res;
}
