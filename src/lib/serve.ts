import { createReadStream, statSync } from "fs";
import { Readable } from "stream";
import { filePath } from "@/lib/storage";
import { attachmentHeader } from "@/lib/zip";
import { canPreview } from "@/lib/preview";

type StoredFile = { storedName: string; name: string; mimeType: string };

/**
 * Streams a stored file as a download, or inline for safe preview types (?inline=1).
 * Supports HTTP Range requests, so videos can seek and interrupted downloads can resume.
 * Returns null when the file is missing on disk.
 * `countAsDownload` is true only for a fresh, non-preview download (not for range continuations).
 */
export function serveStoredFile(
  req: Request,
  file: StoredFile,
  wantInline: boolean
): { response: Response; countAsDownload: boolean } | null {
  const p = filePath(file.storedName);
  let size: number;
  try {
    size = statSync(p).size;
  } catch {
    return null;
  }

  const inline = wantInline && canPreview(file.mimeType);
  const ascii = file.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const headers: Record<string, string> = {
    "Content-Type": file.mimeType || "application/octet-stream",
    "Content-Disposition": inline
      ? `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name)}`
      : attachmentHeader(file.name),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff", // never let the browser guess a scriptable type
    "Cache-Control": "private, no-store",
  };

  const range = req.headers.get("range");
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (m && (m[1] !== "" || m[2] !== "") && size > 0) {
    let start: number;
    let end: number;
    if (m[1] === "") {
      start = Math.max(0, size - Number(m[2])); // "bytes=-500" = last 500 bytes
      end = size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
    }
    if (!Number.isFinite(start) || start > end || start >= size) {
      return {
        response: new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } }),
        countAsDownload: false,
      };
    }
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    headers["Content-Length"] = String(end - start + 1);
    const body = Readable.toWeb(createReadStream(p, { start, end })) as unknown as ReadableStream;
    return { response: new Response(body, { status: 206, headers }), countAsDownload: !inline && start === 0 };
  }

  headers["Content-Length"] = String(size);
  const body = Readable.toWeb(createReadStream(p)) as unknown as ReadableStream;
  return { response: new Response(body, { status: 200, headers }), countAsDownload: !inline };
}
