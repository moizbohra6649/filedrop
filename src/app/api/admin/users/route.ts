import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

/** GET /api/admin/users — list all users with file counts, plan & verification state */
export async function GET(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const users = await db.user.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      files: { select: { size: true, downloads: true } },
      plan: { select: { name: true } },
    },
  });

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      emailVerified: u.emailVerified,
      verifyToken: u.emailVerified ? null : u.verifyToken, // admin uses this for manual verification links
      planId: u.planId,
      planName: u.plan?.name ?? "Free",
      createdAt: u.createdAt,
      fileCount: u.files.length,
      storage: u.files.reduce((s, f) => s + f.size, 0),
      downloads: u.files.reduce((s, f) => s + f.downloads, 0),
    })),
  });
}
