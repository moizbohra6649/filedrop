import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { deleteStoredFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/admin/files/:id — delete any file */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;

  const file = await db.file.findUnique({ where: { id } });
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

  deleteStoredFile(file.storedName);
  await db.file.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
