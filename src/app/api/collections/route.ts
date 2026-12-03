import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { MAX_LINK_FILES, ownerCollection } from "@/lib/collections";
import { buildItemPath, uniquePaths } from "@/lib/zip";

const SUMMARY_INCLUDE = { items: { select: { file: { select: { size: true } } } } } as const;

/** GET /api/collections — my multi-file / folder share links */
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const links = await db.collection.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: SUMMARY_INCLUDE,
  });
  return NextResponse.json({ links: links.map(ownerCollection) });
}

/**
 * POST /api/collections — one share link for many files.
 * body { name?, isFolder?, items: [{ fileId, path? }] }  (path = relative path for folder uploads)
 *   or { name?, fileIds: string[] }
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const raw: Array<{ fileId?: unknown; path?: unknown }> = Array.isArray(body?.items)
    ? body.items
    : Array.isArray(body?.fileIds)
      ? body.fileIds.map((id: unknown) => ({ fileId: id }))
      : [];

  // keep first occurrence of each file, in the order given
  const clientPath = new Map<string, string>();
  for (const r of raw) {
    const id = String(r?.fileId ?? "");
    if (id && !clientPath.has(id)) clientPath.set(id, typeof r?.path === "string" ? r.path : "");
  }
  const ids = [...clientPath.keys()];
  if (ids.length === 0) {
    return NextResponse.json({ error: "Select at least one file." }, { status: 400 });
  }
  if (ids.length > MAX_LINK_FILES) {
    return NextResponse.json({ error: `A link can hold up to ${MAX_LINK_FILES} files.` }, { status: 400 });
  }

  const files = await db.file.findMany({
    where: { id: { in: ids }, userId: user.id },
    select: { id: true, name: true },
  });
  if (files.length !== ids.length) {
    return NextResponse.json({ error: "Some of the selected files were not found." }, { status: 404 });
  }
  const byId = new Map(files.map((f) => [f.id, f]));
  const paths = uniquePaths(ids.map((id) => buildItemPath(clientPath.get(id), byId.get(id)!.name)));

  const typedName = (body?.name ?? "").toString().trim().slice(0, 120);
  const name = typedName || (ids.length === 1 ? byId.get(ids[0])!.name : `${ids.length} files`);

  const created = await db.collection.create({
    data: {
      name,
      isFolder: !!body?.isFolder,
      userId: user.id,
      items: { createMany: { data: ids.map((fileId, i) => ({ fileId, path: paths[i] })) } },
    },
    include: SUMMARY_INCLUDE,
  });

  return NextResponse.json({ collection: ownerCollection(created) }, { status: 201 });
}
