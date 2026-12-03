import { mkdirSync, unlinkSync, existsSync } from "fs";
import path from "path";

// UPLOAD_DIR (env) lets the production server keep files outside the build folder — `npm start` sets it
// to <project>/uploads. Without it, files go to ./uploads of the current folder (dev, `next start`).
export const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(process.cwd(), "uploads");

export function ensureUploadDir() {
  mkdirSync(UPLOAD_DIR, { recursive: true });
}

export function filePath(storedName: string): string {
  return path.join(UPLOAD_DIR, storedName);
}

export function deleteStoredFile(storedName: string) {
  try {
    const p = filePath(storedName);
    if (existsSync(p)) unlinkSync(p);
  } catch {
    // ignore disk errors on delete
  }
}

export function sanitizeName(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ]+/g, "_").slice(-120);
  return base || "file";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${units[i]}`;
}
