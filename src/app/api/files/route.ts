import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { writeFile } from "fs/promises";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { ensureSeed } from "@/lib/seed";
import { ensureUploadDir, sanitizeName, UPLOAD_DIR, filePath } from "@/lib/storage";
import { existsSync } from "fs";
import path from "path";
import { getSettings } from "@/lib/settings";

const MULTIPART_MAX = 100 * 1024 * 1024; // one multipart request (the app sends ≤ 64 MB batches)

/** GET /api/files — list current user's files + aggregate stats */
export async function GET(req: NextRequest) {
  await ensureSeed();
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const files = await db.file.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });

  const [totalFiles, totalSize, totalDownloads] = await Promise.all([
    db.file.count({ where: { userId: user.id } }),
    db.file.aggregate({ where: { userId: user.id }, _sum: { size: true } }),
    db.file.aggregate({ where: { userId: user.id }, _sum: { downloads: true } }),
  ]);

  return NextResponse.json({
    files: files.map((f) => ({
      id: f.id,
      name: f.name,
      size: f.size,
      mimeType: f.mimeType,
      isPublic: f.isPublic,
      shareToken: f.shareToken,
      downloads: f.downloads,
      expiresAt: f.expiresAt,
      hasPassword: !!f.passwordHash,
      userId: f.userId,
      createdAt: f.createdAt,
      shareUrl: `/api/share/${f.shareToken}`,
    })),
    stats: {
      totalFiles,
      totalSize: totalSize._sum.size ?? 0,
      totalDownloads: totalDownloads._sum.downloads ?? 0,
      activeLinks: files.filter((f) => f.isPublic).length,
    },
  });
}

/** POST /api/files — multipart upload, accepts any number of files (unlimited) */
export async function POST(req: NextRequest) {
  await ensureSeed();
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // This route reads the whole request into memory, so keep it for small files.
  // Big files go through the chunked API (/api/uploads), which the app uses for anything ≥ 8 MB.
  const length = Number(req.headers.get("content-length"));
  if (!length) {
    return NextResponse.json({ error: "Content-Length header is required." }, { status: 411 });
  }
  if (length > MULTIPART_MAX) {
    return NextResponse.json(
      {
        error: `This request is too large (max ${MULTIPART_MAX / 1024 / 1024} MB). Reload the page and try again — big files are sent in chunks.`,
      },
      { status: 413 }
    );
  }

  ensureUploadDir();

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload payload." }, { status: 400 });
  }

  // "paths" (optional) holds the folder-relative path of each "files" entry, in the same order.
  const paths = form.getAll("paths");
  const entries = [
    ...form.getAll("files").map((entry, i) => ({ entry, path: typeof paths[i] === "string" ? paths[i] : "" })),
    ...form.getAll("file").map((entry) => ({ entry, path: "" })),
  ];
  if (entries.length === 0) {
    return NextResponse.json({ error: "No files received." }, { status: 400 });
  }

  const saved: Array<{ id: string; name: string; size: number; mimeType: string; path: string }> = [];
  const failed: Array<{ name: string; reason: string }> = [];
  const settings = await getSettings();
  const maxBytes = (Number(settings.maxFileSizeMB) || 0) * 1024 * 1024;

  for (const { entry, path: clientPath } of entries) {
    // skip blank form fields (no file chosen); real empty files (0 bytes, with a name) are kept
    if (typeof entry === "string" || (entry.size === 0 && !entry.name)) continue;
    if (maxBytes > 0 && entry.size > maxBytes) {
      failed.push({ name: entry.name || "file", reason: `Larger than the admin limit (${settings.maxFileSizeMB} MB per file).` });
      continue;
    }
    try {
      const original = sanitizeName(entry.name || "file");
      const storedName = `${Date.now()}-${randomBytes(8).toString("hex")}-${original}`;
      const buffer = Buffer.from(await entry.arrayBuffer());
      await writeFile(path.join(UPLOAD_DIR, storedName), buffer);
      // sanity check
      if (!existsSync(filePath(storedName))) throw new Error("write failed");

      const record = await db.file.create({
        data: {
          name: original,
          storedName,
          size: buffer.length,
          mimeType: entry.type || "application/octet-stream",
          userId: user.id,
          expiresAt: null, // unlimited time — files never expire
        },
      });
      saved.push({
        id: record.id,
        name: record.name,
        size: record.size,
        mimeType: record.mimeType,
        path: clientPath.slice(0, 1000),
      });
    } catch (err) {
      console.error("upload item error", err);
      failed.push({ name: entry.name || "file", reason: "Could not store this file." });
    }
  }

  if (saved.length === 0) {
    return NextResponse.json({ error: "Upload failed.", failed }, { status: 500 });
  }

  return NextResponse.json({ files: saved, failed }, { status: 201 });
}
