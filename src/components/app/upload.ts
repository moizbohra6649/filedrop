/** Client-side helpers for uploading files and whole folders. */

export type UploadItem = {
  file: File;
  path: string; // relative path incl. file name, e.g. "Trip/day1/a.jpg" (just the name for loose files)
};

export type UploadedFile = { id: string; name: string; size: number; mimeType: string; path: string };
export type UploadFailure = { name: string; reason: string };

// OS junk that should never end up in a shared folder
const JUNK = new Set([".ds_store", "thumbs.db", "desktop.ini"]);
const isJunk = (name: string) => JUNK.has(name.toLowerCase());

/** Files from <input type="file"> (with webkitdirectory they carry webkitRelativePath). */
export function itemsFromFileList(list: FileList | File[]): UploadItem[] {
  return Array.from(list)
    .filter((f) => !isJunk(f.name))
    .map((f) => ({ file: f, path: f.webkitRelativePath || f.name }));
}

/**
 * Reads a drag & drop, walking into dropped folders.
 * Must be called synchronously inside the drop handler (the browser clears the data afterwards).
 */
export function readDrop(dt: DataTransfer): Promise<{ items: UploadItem[]; hasFolder: boolean }> {
  const entries = Array.from(dt.items ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => (typeof i.webkitGetAsEntry === "function" ? i.webkitGetAsEntry() : null));
  const hasFolder = entries.some((e) => e?.isDirectory);
  if (!hasFolder) return Promise.resolve({ items: itemsFromFileList(dt.files), hasFolder: false });

  return (async () => {
    const items: UploadItem[] = [];
    for (const entry of entries) if (entry) await walk(entry, items);
    return { items, hasFolder: true };
  })();
}

async function walk(entry: FileSystemEntry, out: UploadItem[]) {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    if (!isJunk(file.name)) out.push({ file, path: entry.fullPath.replace(/^\/+/, "") });
    return;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns results in chunks (~100); keep reading until it returns nothing
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (batch.length === 0) break;
      for (const child of batch) await walk(child, out);
    }
  }
}

/**
 * Link name + in-link paths for a folder upload. One dropped folder "Trip" → link "Trip" with paths
 * relative to it ("day1/a.jpg"); several folders/files keep their top-level names.
 */
export function planFolderLink(items: UploadItem[]): { name: string; items: UploadItem[] } {
  const tops = [...new Set(items.map((i) => (i.path.includes("/") ? i.path.split("/")[0] : "")))];
  if (tops.length === 1 && tops[0]) {
    const top = tops[0];
    return { name: top, items: items.map((i) => ({ ...i, path: i.path.slice(top.length + 1) })) };
  }
  const folders = tops.filter(Boolean);
  const name = folders.length > 0 ? `${folders[0]} + ${tops.length - 1} more` : `${items.length} files`;
  return { name, items };
}

/** Splits an upload into requests of at most ~64 MB / 50 files (one big file goes alone). */
export function makeBatches(items: UploadItem[], maxBytes = 64 * 1024 * 1024, maxCount = 50): UploadItem[][] {
  const batches: UploadItem[][] = [];
  let current: UploadItem[] = [];
  let bytes = 0;
  for (const item of items) {
    if (current.length > 0 && (bytes + item.file.size > maxBytes || current.length >= maxCount)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(item);
    bytes += item.file.size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

/** Uploads one batch with progress; resolves with the server's answer (rejects only on network errors). */
export function sendBatch(
  batch: UploadItem[],
  onProgress: (fraction: number) => void,
  onStart?: (xhr: XMLHttpRequest) => void // lets the caller abort (Cancel upload)
): Promise<{ status: number; files: UploadedFile[]; failed: UploadFailure[]; error?: string }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const { file, path } of batch) {
      form.append("files", file);
      form.append("paths", path);
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/files");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data: { files?: UploadedFile[]; failed?: UploadFailure[]; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ status: xhr.status, files: data.files ?? [], failed: data.failed ?? [], error: data.error });
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("aborted"));
    onStart?.(xhr);
    xhr.send(form);
  });
}

// ───────────────────────── chunked (resumable) upload for big files ─────────────────────────

/** Files this big or bigger are sent in chunks (must match the server's CHUNK_MAX). */
export const CHUNKED_FROM = 8 * 1024 * 1024;
const CHUNK_SIZE = 8 * 1024 * 1024;
const MAX_ATTEMPTS = 5; // per chunk, with 1s / 2s / 4s / 8s waits in between

export class UploadError extends Error {
  constructor(
    message: string,
    public status = 0,
    public cancelled = false
  ) {
    super(message);
  }
}

type ChunkOptions = {
  onProgress: (bytesDone: number) => void; // bytes of this file the server has (incl. the chunk in flight)
  onXhr: (xhr: XMLHttpRequest | null) => void; // lets the caller abort (Cancel upload)
  isCancelled: () => boolean;
  onResume?: (fromBytes: number) => void; // an earlier, unfinished upload of this file is being continued
};

// Remembers unfinished uploads so picking the same file again continues where it stopped.
const resumeKey = (item: UploadItem) =>
  `fd-up:${item.path}:${item.file.size}:${item.file.lastModified}`;
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
  del: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Waits `ms`, but returns early when the upload is cancelled. */
async function pause(ms: number, isCancelled: () => boolean) {
  const end = Date.now() + ms;
  while (Date.now() < end && !isCancelled()) await new Promise((r) => setTimeout(r, Math.min(250, end - Date.now())));
}

/** One PUT of raw bytes; resolves with the HTTP answer, rejects "network" / "aborted". */
function putChunk(
  id: string,
  offset: number,
  chunk: Blob,
  onLoaded: (bytes: number) => void,
  onXhr: (xhr: XMLHttpRequest | null) => void
): Promise<{ status: number; data: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/uploads/${id}?offset=${offset}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => onLoaded(e.loaded);
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("aborted"));
    onXhr(xhr);
    xhr.send(chunk);
  });
}

/**
 * Uploads one big file in 8 MB chunks. Network drops are retried automatically; if the tab is closed
 * or the connection stays down, selecting the same file again later continues from where it stopped.
 */
export async function uploadChunked(item: UploadItem, opts: ChunkOptions): Promise<UploadedFile> {
  const { file } = item;
  const key = resumeKey(item);
  let id = store.get(key);
  let offset = 0;

  // 1. continue an earlier upload of this same file, if the server still has it
  if (id) {
    const res = await fetch(`/api/uploads/${id}`).catch(() => null);
    const data = res ? await readJson(res) : {};
    if (res?.ok && data.size === file.size && typeof data.received === "number") {
      offset = data.received;
      if (offset > 0) opts.onResume?.(offset);
    } else {
      store.del(key);
      id = null;
    }
  }

  // 2. otherwise start a new upload
  if (!id) {
    const res = await fetch("/api/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: file.name, size: file.size, mimeType: file.type, path: item.path }),
    }).catch(() => null);
    if (!res) throw new UploadError("Network error — could not start the upload.");
    const data = await readJson(res);
    if (!res.ok || typeof data.id !== "string") {
      throw new UploadError((data.error as string) || "Could not start the upload.", res.status);
    }
    id = data.id;
    store.set(key, id);
  }
  const uploadId = id;

  const cancel = async (): Promise<never> => {
    store.del(key);
    await fetch(`/api/uploads/${uploadId}`, { method: "DELETE", keepalive: true }).catch(() => {});
    throw new UploadError("Upload cancelled.", 0, true);
  };

  // 3. send the chunks in order
  opts.onProgress(offset);
  let attempts = 0;
  while (offset < file.size) {
    if (opts.isCancelled()) return cancel();
    const chunk = file.slice(offset, Math.min(offset + CHUNK_SIZE, file.size));
    const start = offset;
    let res: { status: number; data: Record<string, unknown> } | null = null;
    try {
      res = await putChunk(uploadId, start, chunk, (b) => opts.onProgress(start + b), opts.onXhr);
    } catch {
      if (opts.isCancelled()) return cancel();
    } finally {
      opts.onXhr(null);
    }

    if (res && res.status === 200 && typeof res.data.received === "number") {
      offset = res.data.received;
      attempts = 0;
      opts.onProgress(offset);
      continue;
    }
    if (res?.status === 409 && typeof res.data.received === "number") {
      // the server is at another byte (e.g. an earlier answer got lost) — continue from there
      offset = res.data.received;
      if (++attempts >= MAX_ATTEMPTS) break;
      continue;
    }
    if (res && res.status !== 0 && res.status < 500 && res.status !== 408 && res.status !== 429) {
      if (res.status === 404) store.del(key);
      throw new UploadError((res.data.error as string) || `Upload failed (${res.status}).`, res.status);
    }

    // network error or temporary server problem: wait, ask the server where it is, try again
    if (++attempts >= MAX_ATTEMPTS) break;
    await pause(1000 * 2 ** (attempts - 1), opts.isCancelled);
    if (opts.isCancelled()) return cancel();
    const status = await fetch(`/api/uploads/${uploadId}`).catch(() => null);
    if (status?.ok) {
      const data = await readJson(status);
      if (typeof data.received === "number") offset = data.received;
    } else if (status?.status === 404) {
      store.del(key);
      throw new UploadError("This upload was lost on the server. Please upload the file again.", 404);
    }
  }
  if (offset < file.size) {
    throw new UploadError("Connection lost — select the same file again to resume where it stopped.");
  }

  // 4. all bytes are there: turn it into a file
  for (let i = 0; ; i++) {
    if (opts.isCancelled()) return cancel();
    const res = await fetch(`/api/uploads/${uploadId}/complete`, { method: "POST" }).catch(() => null);
    const data = res ? await readJson(res) : {};
    if (res?.ok && data.file) {
      store.del(key);
      return data.file as UploadedFile;
    }
    if (res && res.status < 500) {
      if (res.status === 404) store.del(key);
      throw new UploadError((data.error as string) || "Could not finish the upload.", res.status);
    }
    if (i >= 2) throw new UploadError("Could not finish the upload — select the same file again to retry.");
    await pause(2000, opts.isCancelled);
  }
}

/** Starts a browser download of a POST response (used for "Download selected as ZIP"). */
export function postDownload(url: string, field: string, values: string[]) {
  let frame = document.querySelector<HTMLIFrameElement>('iframe[name="fd-download"]');
  if (!frame) {
    frame = document.createElement("iframe");
    frame.name = "fd-download";
    frame.style.display = "none";
    document.body.appendChild(frame);
  }
  const form = document.createElement("form");
  form.method = "POST";
  form.action = url;
  form.target = "fd-download"; // keeps the app on screen; the ZIP downloads in the background
  for (const v of values) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = field;
    input.value = v;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
  form.remove();
}

/** Copies text to the clipboard; returns false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
}
