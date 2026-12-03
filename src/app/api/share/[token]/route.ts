import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ token: string }> };

/** GET /api/share/:token — public metadata for a shared file */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { token } = await ctx.params;
  const file = await db.file.findUnique({
    where: { shareToken: token },
    include: { user: { select: { name: true, email: true } } },
  });

  if (!file) {
    return NextResponse.json({ error: "This link is invalid or the file was removed." }, { status: 404 });
  }
  if (!file.isPublic) {
    return NextResponse.json({ error: "Sharing is turned off for this file." }, { status: 403 });
  }
  if (file.expiresAt && file.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "This share link has expired." }, { status: 410 });
  }

  // Password-protected links require unlocking before metadata is revealed
  if (file.passwordHash) {
    return NextResponse.json({ requiresPassword: true });
  }

  return NextResponse.json({
    file: {
      name: file.name,
      size: file.size,
      mimeType: file.mimeType,
      downloads: file.downloads,
      createdAt: file.createdAt,
      expiresAt: file.expiresAt,
      ownerName: file.user?.name ?? "Anonymous",
      downloadUrl: `/api/share/${token}/download`,
    },
  });
}
