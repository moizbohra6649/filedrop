import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { deleteStoredFile } from "@/lib/storage";
import { parseExpiresAt } from "@/lib/collections";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/files/:id — rename or toggle public share link */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  const file = await db.file.findUnique({ where: { id } });
  if (!file || (file.userId !== user.id && user.role !== "ADMIN")) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const data: { name?: string; isPublic?: boolean; passwordHash?: string | null; expiresAt?: Date | null } = {};
  // Share-link expiry (the file itself stays in the owner's account)
  if (body?.expiresAt !== undefined) {
    const parsed = parseExpiresAt(body.expiresAt);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    data.expiresAt = parsed.value;
  }
  if (typeof body?.name === "string") {
    const name = body.name.trim();
    if (!name || name.length > 200) {
      return NextResponse.json({ error: "Invalid file name." }, { status: 400 });
    }
    data.name = name;
  }
  if (typeof body?.isPublic === "boolean") {
    data.isPublic = body.isPublic;
  }
  // Password protection for the share link
  if (body?.password !== undefined) {
    if (body.password === null || body.password === "") {
      data.passwordHash = null; // remove protection
    } else {
      const pw = String(body.password);
      if (pw.length < 4) {
        return NextResponse.json({ error: "Password must be at least 4 characters." }, { status: 400 });
      }
      if (pw.length > 100) {
        return NextResponse.json({ error: "Password too long." }, { status: 400 });
      }
      data.passwordHash = await bcrypt.hash(pw, 10);
    }
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const updated = await db.file.update({ where: { id }, data });
  // never send the password hash or the on-disk name back
  return NextResponse.json({
    file: {
      id: updated.id,
      name: updated.name,
      isPublic: updated.isPublic,
      hasPassword: !!updated.passwordHash,
      expiresAt: updated.expiresAt,
    },
  });
}

/** DELETE /api/files/:id — remove file from disk + database */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  const file = await db.file.findUnique({ where: { id } });
  if (!file || (file.userId !== user.id && user.role !== "ADMIN")) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  deleteStoredFile(file.storedName);
  await db.file.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
