import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { deleteStoredFile } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/users/:id — manual controls:
 * body { role?: "ADMIN"|"USER" } — promote/demote
 * body { planId?: string|null }  — assign plan manually (null = Free)
 * body { emailVerified?: boolean } — verify/unverify manually
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));

  const data: { role?: string; planId?: string | null; emailVerified?: boolean; verifyToken?: string | null } = {};

  if (body?.role !== undefined) {
    const role = body.role === "ADMIN" ? "ADMIN" : body.role === "USER" ? "USER" : null;
    if (!role) return NextResponse.json({ error: "Invalid role." }, { status: 400 });
    data.role = role;
    if (id === admin.id) {
      return NextResponse.json({ error: "You cannot change your own role." }, { status: 400 });
    }
  }

  if (body?.planId !== undefined) {
    if (body.planId === null || body.planId === "") {
      data.planId = null;
    } else {
      const plan = await db.plan.findUnique({ where: { id: String(body.planId) } });
      if (!plan) return NextResponse.json({ error: "Plan not found." }, { status: 404 });
      data.planId = plan.id;
    }
  }

  if (body?.emailVerified !== undefined) {
    data.emailVerified = !!body.emailVerified;
    data.verifyToken = data.emailVerified ? null : (await db.user.findUnique({ where: { id } }))?.verifyToken ?? null;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const user = await db.user.update({ where: { id }, data }).catch(() => null);
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** DELETE /api/admin/users/:id — delete user and all their files */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  if (id === admin.id) {
    return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
  }

  const user = await db.user.findUnique({ where: { id }, include: { files: true } });
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  for (const f of user.files) deleteStoredFile(f.storedName);
  await db.user.delete({ where: { id } }); // cascades to files + orders
  return NextResponse.json({ ok: true });
}
