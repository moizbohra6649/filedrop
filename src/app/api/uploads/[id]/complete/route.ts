import { promises as fsp } from "fs";
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { deleteStoredFile, ensureUploadDir, filePath } from "@/lib/storage";
import { partPath, readSession, receivedBytes, removeSession, withLock } from "@/lib/chunked";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/uploads/:id/complete — all bytes are in: turn the upload into a normal file */
export async function POST(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const s = await readSession(id, user.id);
  if (!s) {
    return NextResponse.json({ error: "This upload was not found (it may have expired)." }, { status: 404 });
  }

  return withLock(id, async () => {
    const received = await receivedBytes(id);
    if (received !== s.size) {
      return NextResponse.json({ error: "The upload is not complete yet.", received }, { status: 409 });
    }

    ensureUploadDir();
    const storedName = `${Date.now()}-${randomBytes(8).toString("hex")}-${s.name}`;
    await fsp.rename(partPath(id), filePath(storedName)); // same folder tree → instant, no copy

    try {
      const record = await db.file.create({
        data: { name: s.name, storedName, size: s.size, mimeType: s.mimeType, userId: user.id, expiresAt: null },
      });
      await removeSession(id);
      return NextResponse.json(
        { file: { id: record.id, name: record.name, size: record.size, mimeType: record.mimeType, path: s.path } },
        { status: 201 }
      );
    } catch (err) {
      console.error("chunked upload finalize error", err);
      deleteStoredFile(storedName);
      await removeSession(id);
      return NextResponse.json({ error: "Could not store this file." }, { status: 500 });
    }
  });
}
