import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { parseExpiresAt } from "@/lib/collections";

type Ctx = { params: Promise<{ id: string }> };

async function ownLink(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { id } = await ctx.params;
  const link = await db.collection.findUnique({ where: { id } });
  if (!link || (link.userId !== user.id && user.role !== "ADMIN")) {
    return { error: NextResponse.json({ error: "Link not found." }, { status: 404 }) };
  }
  return { link };
}

/** PATCH /api/collections/:id — rename, turn sharing on/off, set/remove password */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { link, error } = await ownLink(req, ctx);
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const data: { name?: string; isPublic?: boolean; passwordHash?: string | null; expiresAt?: Date | null } = {};
  if (body?.expiresAt !== undefined) {
    const parsed = parseExpiresAt(body.expiresAt);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    data.expiresAt = parsed.value;
  }
  if (typeof body?.name === "string") {
    const name = body.name.trim();
    if (!name || name.length > 120) {
      return NextResponse.json({ error: "Invalid link name." }, { status: 400 });
    }
    data.name = name;
  }
  if (typeof body?.isPublic === "boolean") data.isPublic = body.isPublic;
  if (body?.password !== undefined) {
    if (body.password === null || body.password === "") {
      data.passwordHash = null;
    } else {
      const pw = String(body.password);
      if (pw.length < 4) {
        return NextResponse.json({ error: "Password must be at least 4 characters." }, { status: 400 });
      }
      if (pw.length > 100) return NextResponse.json({ error: "Password too long." }, { status: 400 });
      data.passwordHash = await bcrypt.hash(pw, 10);
    }
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  await db.collection.update({ where: { id: link.id }, data });
  return NextResponse.json({ ok: true });
}

/** DELETE /api/collections/:id — removes only the link; the files stay in "My files" */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const { link, error } = await ownLink(req, ctx);
  if (error) return error;
  await db.collection.delete({ where: { id: link.id } });
  return NextResponse.json({ ok: true });
}
