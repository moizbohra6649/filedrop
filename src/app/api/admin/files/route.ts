import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

/** GET /api/admin/files — list all files on platform */
export async function GET(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const files = await db.file.findMany({
    orderBy: { createdAt: "desc" },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  return NextResponse.json({
    files: files.map((f) => ({
      id: f.id,
      name: f.name,
      size: f.size,
      mimeType: f.mimeType,
      downloads: f.downloads,
      isPublic: f.isPublic,
      createdAt: f.createdAt,
      owner: f.user ? { id: f.user.id, name: f.user.name, email: f.user.email } : null,
    })),
  });
}
