/**
 * File types the browser may show inline (preview). Deliberately excludes HTML, SVG, XML and other
 * formats that can run scripts — those would execute on our own origin if served inline.
 * Safe to import from client and server code.
 */
const PREVIEW_TYPES =
  /^(image\/(png|jpe?g|gif|webp|avif|bmp)|video\/(mp4|webm|ogg|quicktime)|audio\/(mpeg|mp3|mp4|ogg|wav|x-wav|wave|webm|aac|flac|x-flac|x-m4a)|application\/pdf)$/i;

export function canPreview(mimeType: string | null | undefined): boolean {
  return PREVIEW_TYPES.test((mimeType || "").trim());
}

export type PreviewKind = "image" | "video" | "audio" | "pdf";

export function previewKind(mimeType: string): PreviewKind | null {
  if (!canPreview(mimeType)) return null;
  const m = mimeType.toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  return "pdf";
}

/** Adds inline=1 to a download URL (keeps an existing ?ut= unlock token). */
export function previewUrl(downloadUrl: string): string {
  return downloadUrl + (downloadUrl.includes("?") ? "&" : "?") + "inline=1";
}

/** Link expiry helpers (expiresAt null = never). */
export function isExpired(expiresAt: string | Date | null | undefined): boolean {
  return !!expiresAt && new Date(expiresAt).getTime() <= Date.now();
}
