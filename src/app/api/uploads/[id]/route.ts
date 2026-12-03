import { promises as fsp } from "fs";
import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import {
  CHUNK_MAX,
  partPath,
  readBodyCapped,
  readSession,
  receivedBytes,
  removeSession,
  withLock,
} from "@/lib/chunked";

type Ctx = { params: Promise<{ id: string }> };

const GONE = { error: "This upload was not found (it may have expired). Please start it again." };

/** GET /api/uploads/:id — how many bytes the server has (used to resume) */
export async function GET(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const s = await readSession(id, user.id);
  const received = s ? await receivedBytes(id) : -1;
  if (!s || received < 0) return NextResponse.json(GONE, { status: 404 });
  return NextResponse.json({ received, size: s.size, name: s.name });
}

/** PUT /api/uploads/:id?offset=N — append one chunk (raw bytes) at byte N */
export async function PUT(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const s = await readSession(id, user.id);
  if (!s) return NextResponse.json(GONE, { status: 404 });

  const offset = Number(req.nextUrl.searchParams.get("offset"));
  if (!Number.isSafeInteger(offset) || offset < 0) {
    return NextResponse.json({ error: "Invalid offset." }, { status: 400 });
  }
  const chunk = await readBodyCapped(req, CHUNK_MAX);
  if (chunk === null) {
    return NextResponse.json({ error: `A chunk can be at most ${CHUNK_MAX} bytes.` }, { status: 413 });
  }
  if (chunk.length === 0) return NextResponse.json({ error: "Empty chunk." }, { status: 400 });

  return withLock(id, async () => {
    const received = await receivedBytes(id);
    if (received < 0) return NextResponse.json(GONE, { status: 404 });
    // The client must continue exactly where the server is; otherwise tell it where that is.
    if (offset !== received) {
      return NextResponse.json({ error: "Offset mismatch.", received }, { status: 409 });
    }
    if (received + chunk.length > s.size) {
      return NextResponse.json({ error: "More data than the declared file size." }, { status: 400 });
    }
    await fsp.appendFile(partPath(id), chunk);
    return NextResponse.json({ received: received + chunk.length, size: s.size });
  });
}

/** DELETE /api/uploads/:id — cancel and discard an unfinished upload */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const s = await readSession(id, user.id);
  if (!s) return NextResponse.json(GONE, { status: 404 });
  await withLock(id, () => removeSession(id));
  return NextResponse.json({ ok: true });
}
