export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  emailVerified?: boolean;
  planId?: string | null;
  planName?: string | null;
};

export type FileItem = {
  id: string;
  name: string;
  storedName?: string;
  size: number;
  mimeType: string;
  isPublic: boolean;
  shareToken: string;
  downloads: number;
  expiresAt: string | null;
  hasPassword?: boolean;
  userId?: string;
  createdAt: string;
};

/** One share link holding several files (or a whole uploaded folder). */
export type ShareLinkItem = {
  id: string;
  name: string;
  isFolder: boolean;
  shareToken: string;
  isPublic: boolean;
  hasPassword: boolean;
  downloads: number;
  createdAt: string;
  expiresAt: string | null;
  fileCount: number;
  totalSize: number;
};

export type PublicSiteSettings = {
  siteName: string;
  tagline: string;
  supportEmail: string;
  announcement: string;
  allowRegistration: boolean;
  requireEmailVerification: boolean;
  maxFileSizeMB: number;
  paymentMode: "manual" | "razorpay";
  razorpayKeyId: string;
  paymentInstructions: string;
};

export type OrderItem = {
  id: string;
  planName: string;
  amount: number;
  currency: string;
  status: string; // PENDING | PAID | REJECTED
  method: string; // MANUAL | RAZORPAY
  txnRef: string | null;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  note?: string | null;
  createdAt: string;
  user?: { id: string; name: string; email: string } | null;
};

export type PlanItem = {
  id: string;
  name: string;
  price: number;
  currency: string;
  period: string;
  badge: string | null;
  isActive: boolean;
  order: number;
  featureList: string[];
};

export type AdminUserItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  emailVerified: boolean;
  verifyToken: string | null;
  planId: string | null;
  planName: string;
  createdAt: string;
  fileCount: number;
  storage: number;
  downloads: number;
};

export type AdminFileItem = {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  downloads: number;
  isPublic: boolean;
  createdAt: string;
  owner: { id: string; name: string; email: string } | null;
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export type FileKind = "image" | "video" | "audio" | "pdf" | "archive" | "code" | "sheet" | "doc" | "file";

export function fileKind(mime: string, name: string): FileKind {
  const m = (mime || "").toLowerCase();
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (m.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)) return "image";
  if (m.startsWith("video/") || ["mp4", "mkv", "mov", "avi", "webm"].includes(ext)) return "video";
  if (m.startsWith("audio/") || ["mp3", "wav", "ogg", "flac", "m4a"].includes(ext)) return "audio";
  if (m === "application/pdf" || ext === "pdf") return "pdf";
  if (m.includes("zip") || m.includes("rar") || m.includes("tar") || m.includes("7z") || ["zip", "rar", "tar", "gz", "7z"].includes(ext)) return "archive";
  if (["js", "ts", "tsx", "jsx", "py", "java", "json", "html", "css", "xml", "yml", "yaml"].includes(ext) || m.includes("javascript") || m.includes("json")) return "code";
  if (["xlsx", "xls", "csv"].includes(ext) || m.includes("sheet") || m.includes("excel")) return "sheet";
  if (["doc", "docx", "txt", "md", "rtf"].includes(ext) || m.includes("word") || m.startsWith("text/")) return "doc";
  return "file";
}

export function currencySymbol(code: string): string {
  if (code === "INR") return "₹";
  if (code === "USD") return "$";
  if (code === "EUR") return "€";
  if (code === "GBP") return "£";
  return code + " ";
}
