import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { deleteStoredFile } from "@/lib/storage";
import { MAX_LINK_FILES } from "@/lib/collections";

/** POST /api/files/delete — delete several of my files at once. body { ids: string[] } */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body?.ids) ? [...new Set<string>(body.ids.map(String))].slice(0, MAX_LINK_FILES) : [];
  if (ids.length === 0) return NextResponse.json({ error: "No files selected." }, { status: 400 });

  const files = await db.file.findMany({
    where: { id: { in: ids }, ...(user.role === "ADMIN" ? {} : { userId: user.id }) },
    select: { id: true, storedName: true },
  });
  for (const f of files) deleteStoredFile(f.storedName);
  await db.file.deleteMany({ where: { id: { in: files.map((f) => f.id) } } });

  return NextResponse.json({ ok: true, deleted: files.length });
}
