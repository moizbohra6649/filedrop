import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyShortToken } from "@/lib/auth";

/** Most files one share link may hold. */
export const MAX_LINK_FILES = 5000;

/** Unlock tokens for multi-file links last 1 hour (recipients may download files one by one). */
export const COLLECTION_UNLOCK_TTL = 60 * 60;

export async function loadSharedCollection(token: string) {
  return db.collection.findUnique({
    where: { shareToken: token },
    include: {
      user: { select: { name: true } },
      items: { include: { file: true } },
    },
  });
}

type Shared = NonNullable<Awaited<ReturnType<typeof loadSharedCollection>>>;

/** 404/403/410 response for an unusable link, or null when the link is OK to view. */
export function sharedLinkError(c: Shared | null) {
  if (!c) {
    return NextResponse.json({ error: "This link is invalid or was deleted by its owner." }, { status: 404 });
  }
  if (!c.isPublic) {
    return NextResponse.json({ error: "Sharing is turned off for this link." }, { status: 403 });
  }
  if (c.expiresAt && c.expiresAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "This share link has expired." }, { status: 410 });
  }
  return null;
}

/**
 * Validates an expiry sent by the owner (files and links): null or "" = never expires,
 * otherwise a future date at most 5 years ahead.
 */
export function parseExpiresAt(raw: unknown): { value: Date | null } | { error: string } {
  if (raw === null || raw === "") return { value: null };
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return { error: "Invalid expiry date." };
  if (d.getTime() <= Date.now()) return { error: "The expiry must be in the future." };
  if (d.getTime() > Date.now() + 5 * 365 * 24 * 60 * 60 * 1000) {
    return { error: "The expiry can be at most 5 years ahead." };
  }
  return { value: d };
}

/** True when the link has no password, or the unlock token (?ut=) is valid for it. */
export function isUnlocked(c: Shared, ut: string | null): boolean {
  if (!c.passwordHash) return true;
  if (!ut) return false;
  const payload = verifyShortToken<{ cid: string; st: string; purpose: string }>(ut);
  return !!payload && payload.purpose === "cdl" && payload.cid === c.id && payload.st === c.shareToken;
}

/** Public metadata for a shared link (no owner email, no disk names). */
export function publicCollection(c: Shared, ut?: string) {
  const q = ut ? `?ut=${encodeURIComponent(ut)}` : "";
  const items = [...c.items].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  return {
    name: c.name,
    isFolder: c.isFolder,
    ownerName: c.user?.name ?? "Anonymous",
    createdAt: c.createdAt,
    expiresAt: c.expiresAt,
    downloads: c.downloads,
    fileCount: items.length,
    totalSize: items.reduce((s, i) => s + i.file.size, 0),
    zipUrl: `/api/c/${c.shareToken}/zip${q}`,
    files: items.map((i) => ({
      id: i.file.id,
      path: i.path,
      size: i.file.size,
      mimeType: i.file.mimeType,
      downloadUrl: `/api/c/${c.shareToken}/files/${i.file.id}${q}`,
    })),
  };
}

/** Owner-facing summary of a link. */
export function ownerCollection(c: {
  id: string;
  name: string;
  isFolder: boolean;
  shareToken: string;
  isPublic: boolean;
  passwordHash: string | null;
  downloads: number;
  createdAt: Date;
  expiresAt: Date | null;
  items: Array<{ file: { size: number } }>;
}) {
  return {
    id: c.id,
    name: c.name,
    isFolder: c.isFolder,
    shareToken: c.shareToken,
    isPublic: c.isPublic,
    hasPassword: !!c.passwordHash,
    downloads: c.downloads,
    createdAt: c.createdAt,
    expiresAt: c.expiresAt,
    fileCount: c.items.length,
    totalSize: c.items.reduce((s, i) => s + i.file.size, 0),
  };
}
