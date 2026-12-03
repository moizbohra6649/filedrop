import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { signShortToken } from "@/lib/auth";

type Ctx = { params: Promise<{ token: string }> };

/** POST /api/share/:token/unlock — verify password, return metadata + 10-min unlock token */
export async function POST(req: NextRequest, ctx: Ctx) {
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
  if (!file.passwordHash) {
    return NextResponse.json({ error: "This file is not password protected." }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const password = (body?.password ?? "").toString();
  if (!password) {
    return NextResponse.json({ error: "Please enter the password." }, { status: 400 });
  }

  const match = await bcrypt.compare(password, file.passwordHash);
  if (!match) {
    return NextResponse.json({ error: "Incorrect password. Please try again." }, { status: 401 });
  }

  const unlockToken = signShortToken({ fid: file.id, st: file.shareToken, purpose: "dl" }, 600);

  return NextResponse.json({
    unlockToken,
    file: {
      name: file.name,
      size: file.size,
      mimeType: file.mimeType,
      downloads: file.downloads,
      createdAt: file.createdAt,
      expiresAt: file.expiresAt,
      ownerName: file.user?.name ?? "Anonymous",
      downloadUrl: `/api/share/${token}/download?ut=${encodeURIComponent(unlockToken)}`,
    },
  });
}
