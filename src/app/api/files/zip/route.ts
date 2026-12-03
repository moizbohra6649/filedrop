import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";
import { MAX_LINK_FILES } from "@/lib/collections";
import { uniquePaths, zipResponse } from "@/lib/zip";

/**
 * POST /api/files/zip — owner downloads several of their files as one ZIP.
 * Accepts a form post (field "ids", repeated) so the browser can stream the download directly.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let ids: string[] = [];
  if ((req.headers.get("content-type") || "").includes("application/json")) {
    const body = await req.json().catch(() => ({}));
    ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
  } else {
    const form = await req.formData().catch(() => null);
    ids = form ? form.getAll("ids").map(String) : [];
  }
  ids = [...new Set(ids.filter(Boolean))].slice(0, MAX_LINK_FILES);
  if (ids.length === 0) return NextResponse.json({ error: "No files selected." }, { status: 400 });

  const files = await db.file.findMany({
    where: { id: { in: ids }, ...(user.role === "ADMIN" ? {} : { userId: user.id }) },
  });
  const order = new Map(ids.map((id, i) => [id, i]));
  files.sort((a, b) => order.get(a.id)! - order.get(b.id)!);

  const paths = uniquePaths(files.map((f) => f.name));
  const res = await zipResponse(
    files.map((f, i) => ({ path: paths[i], storedName: f.storedName })),
    `FileDrop-${files.length}-files.zip`
  );
  if (!res) return NextResponse.json({ error: "Files not found." }, { status: 404 });
  return res;
}
