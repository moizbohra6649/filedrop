import { promises as fsp } from "fs";
import path from "path";
import { randomBytes } from "crypto";
import { UPLOAD_DIR } from "@/lib/storage";

/**
 * Chunked (resumable) uploads for big files.
 * Each upload session is two files in uploads/.parts/: <id>.json (metadata) and <id>.part (bytes so far).
 * The bytes received = size of the .part file, so a client can always ask "where do I continue?".
 */

export const CHUNK_MAX = 8 * 1024 * 1024; // largest chunk accepted per request (the client sends exactly this)
const PARTS_DIR = path.join(UPLOAD_DIR, ".parts");
const SESSION_TTL_MS = 3 * 24 * 60 * 60 * 1000; // unfinished uploads are kept 3 days for resuming

export type UploadSession = {
  id: string;
  userId: string;
  name: string; // sanitized file name
  size: number; // total bytes expected
  mimeType: string;
  path: string; // folder-relative path (folder uploads), echoed back on completion
  createdAt: number;
};

const ID_RE = /^[a-f0-9]{32}$/;
const metaPath = (id: string) => path.join(PARTS_DIR, `${id}.json`);
export const partPath = (id: string) => path.join(PARTS_DIR, `${id}.part`);

export async function createSession(data: Omit<UploadSession, "id" | "createdAt">): Promise<UploadSession> {
  await fsp.mkdir(PARTS_DIR, { recursive: true });
  void cleanupStale();
  const session: UploadSession = { ...data, id: randomBytes(16).toString("hex"), createdAt: Date.now() };
  await fsp.writeFile(partPath(session.id), Buffer.alloc(0));
  await fsp.writeFile(metaPath(session.id), JSON.stringify(session));
  return session;
}

/** The session if it exists and belongs to this user, else null. */
export async function readSession(id: string, userId: string): Promise<UploadSession | null> {
  if (!ID_RE.test(id)) return null; // also blocks path tricks like "../"
  try {
    const s = JSON.parse(await fsp.readFile(metaPath(id), "utf8")) as UploadSession;
    return s.userId === userId ? s : null;
  } catch {
    return null;
  }
}

/** Bytes stored so far, or -1 when the part file is gone. */
export async function receivedBytes(id: string): Promise<number> {
  try {
    return (await fsp.stat(partPath(id))).size;
  } catch {
    return -1;
  }
}

export async function removeSession(id: string) {
  await Promise.allSettled([fsp.rm(partPath(id), { force: true }), fsp.rm(metaPath(id), { force: true })]);
}

/** Runs one operation per upload at a time (a retried chunk must not race the original). */
const locks = new Map<string, Promise<unknown>>();
export async function withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(id) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  const tail = run.catch(() => {});
  locks.set(id, tail);
  try {
    return await run;
  } finally {
    if (locks.get(id) === tail) locks.delete(id);
  }
}

/** Reads a request body, refusing more than `max` bytes. Returns null when it is too big. */
export async function readBodyCapped(req: Request, max: number): Promise<Buffer | null> {
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

/** Deletes unfinished uploads nobody touched for SESSION_TTL_MS (runs at most hourly). */
let lastCleanup = 0;
async function cleanupStale() {
  if (Date.now() - lastCleanup < 60 * 60 * 1000) return;
  lastCleanup = Date.now();
  try {
    const names = await fsp.readdir(PARTS_DIR);
    const ids = new Set(names.map((n) => n.replace(/\.(json|part)$/, "")).filter((n) => ID_RE.test(n)));
    for (const id of ids) {
      // a .part keeps getting written while the upload is active, so its time is the "last activity"
      const st = (await fsp.stat(partPath(id)).catch(() => null)) ?? (await fsp.stat(metaPath(id)).catch(() => null));
      if (!st || Date.now() - st.mtimeMs > SESSION_TTL_MS) await removeSession(id);
    }
  } catch {
    // ignore — cleanup is best effort
  }
}
