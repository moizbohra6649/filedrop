import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { sanitizeName } from "@/lib/storage";
import { CHUNK_MAX, createSession } from "@/lib/chunked";

const MAX_TOTAL = 1024 ** 4; // 1 TB hard ceiling per file

/**
 * POST /api/uploads — start a chunked upload for one big file.
 * body { name, size, mimeType?, path? } → { id, chunkSize }
 * Then: PUT /api/uploads/:id?offset=N (raw bytes) … and POST /api/uploads/:id/complete.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const size = Number(body?.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_TOTAL) {
    return NextResponse.json({ error: "Invalid file size." }, { status: 400 });
  }
  const name = sanitizeName((body?.name ?? "").toString() || "file");

  const settings = await getSettings();
  const maxMB = Number(settings.maxFileSizeMB) || 0;
  if (maxMB > 0 && size > maxMB * 1024 * 1024) {
    return NextResponse.json({ error: `Larger than the admin limit (${maxMB} MB per file).` }, { status: 413 });
  }

  const session = await createSession({
    userId: user.id,
    name,
    size,
    mimeType: (body?.mimeType ?? "").toString().slice(0, 200) || "application/octet-stream",
    path: (body?.path ?? "").toString().slice(0, 1000),
  });
  return NextResponse.json({ id: session.id, chunkSize: CHUNK_MAX }, { status: 201 });
}
