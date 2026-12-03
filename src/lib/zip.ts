import { createReadStream, statSync } from "fs";
import { Readable } from "stream";
import { ZipFile } from "yazl";
import { filePath } from "@/lib/storage";

export type ZipEntry = {
  path: string; // path inside the ZIP, e.g. "photos/2024/a.jpg"
  storedName: string; // file name on disk (uploads/)
};

const MAX_DEPTH = 32;
const MAX_PATH = 500;

/**
 * Builds a safe in-ZIP path from a client-supplied relative path ("Trip/day1/a.jpg") and the stored
 * file name. Only the folder part is taken from the client; ".." and absolute paths are dropped.
 */
export function buildItemPath(clientPath: string | null | undefined, fileName: string): string {
  const dirs = String(clientPath ?? "")
    .split(/[\\/]+/)
    .slice(0, -1) // last segment is the file name — use the stored (sanitized) one instead
    .map((p) => p.trim().replace(/[<>:"|?*\u0000-\u001f]+/g, "_").slice(0, 120))
    .filter((p) => p && p !== "." && p !== "..")
    .slice(-MAX_DEPTH);
  const parts = [...dirs, fileName || "file"];
  while (parts.join("/").length > MAX_PATH && parts.length > 1) parts.shift();
  return parts.join("/");
}

/** Makes paths unique (case-insensitive): "a.txt", "a (1).txt", "a (2).txt". */
export function uniquePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  return paths.map((p) => {
    const slash = p.lastIndexOf("/");
    const dot = p.lastIndexOf(".");
    const hasExt = dot > slash + 1;
    const stem = hasExt ? p.slice(0, dot) : p;
    const ext = hasExt ? p.slice(dot) : "";
    let candidate = p;
    for (let n = 1; seen.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})${ext}`;
    seen.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Content-Disposition header that works for non-ASCII names too. */
export function attachmentHeader(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Streams the given files as one ZIP download (stored, not re-compressed — fast for any size;
 * ZIP64 is used automatically for very large files). Files missing on disk are skipped.
 * Returns null when none of the files exist on disk.
 */
export async function zipResponse(entries: ZipEntry[], zipName: string): Promise<Response | null> {
  const zip = new ZipFile();
  const out = zip.outputStream as unknown as Readable;
  const opened: Readable[] = [];
  let added = 0;

  for (const entry of entries) {
    const diskPath = filePath(entry.storedName);
    let stat;
    try {
      stat = statSync(diskPath);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    added++;
    // Lazy: each file is opened only when its turn comes, so huge folders don't exhaust file handles.
    zip.addReadStreamLazy(entry.path, { size: stat.size, mtime: stat.mtime, compress: false }, (cb) => {
      const rs = createReadStream(diskPath);
      rs.on("error", (err) => out.destroy(err));
      opened.push(rs);
      cb(null, rs);
    });
  }
  if (added === 0) return null;

  // Without these listeners a disk error or a cancelled download would crash the server.
  zip.on("error", (err: Error) => out.destroy(err));
  out.on("error", () => {});
  out.on("close", () => opened.forEach((s) => s.destroy()));

  // yazl reports the exact final size synchronously when every entry size is known.
  const size = await new Promise<number>((resolve) => {
    const timer = setTimeout(() => resolve(-1), 2000);
    zip.end(undefined, ((n: number) => {
      clearTimeout(timer);
      resolve(n);
    }) as unknown as () => void);
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/zip",
    "Content-Disposition": attachmentHeader(zipName.endsWith(".zip") ? zipName : `${zipName}.zip`),
    "Cache-Control": "no-store",
  };
  if (size >= 0) headers["Content-Length"] = String(size);

  return new Response(Readable.toWeb(out) as unknown as ReadableStream, { headers });
}
