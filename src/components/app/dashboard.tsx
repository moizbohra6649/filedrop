"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Send,
  LayoutDashboard,
  Shield,
  LogOut,
  UploadCloud,
  Files,
  HardDrive,
  Download,
  Link2,
  Search,
  Copy,
  Trash2,
  Pencil,
  Globe,
  RefreshCw,
  Loader2,
  MoreVertical,
  Lock,
  LockOpen,
  CreditCard,
  Clock,
  CheckCircle2,
  XCircle,
  FolderUp,
  FileArchive,
  X,
  Eye,
  CalendarClock,
  KeyRound,
} from "lucide-react";
import PreviewDialog, { type PreviewTarget } from "./preview-dialog";
import { ChangePasswordDialog, ExpiryDialog, type ExpiryTarget } from "./account-dialogs";
import { canPreview } from "@/lib/preview";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { KindIcon } from "./file-icon";
import ShareLinks, { ExpiryBadge, linkUrl } from "./share-links";
import {
  CHUNKED_FROM,
  copyText,
  itemsFromFileList,
  makeBatches,
  planFolderLink,
  postDownload,
  readDrop,
  sendBatch,
  uploadChunked,
  UploadError,
  type UploadFailure,
  type UploadItem,
  type UploadedFile,
} from "./upload";
import {
  currencySymbol,
  formatBytes,
  formatDate,
  type FileItem,
  type OrderItem,
  type SessionUser,
  type ShareLinkItem,
} from "./types";

type SortKey = "newest" | "oldest" | "name" | "size" | "downloads";

/** Something that can get a share password: a single file or a multi-file link. */
type PasswordTarget = { kind: "file" | "link"; id: string; name: string; hasPassword: boolean };
type RenameTarget = { kind: "file" | "link"; id: string };

function orderStatusMeta(status: string) {
  if (status === "PAID")
    return { icon: CheckCircle2, className: "border-emerald-200 bg-emerald-50 text-emerald-700", label: "Paid" };
  if (status === "REJECTED")
    return { icon: XCircle, className: "border-red-200 bg-red-50 text-red-700", label: "Rejected" };
  return { icon: Clock, className: "border-amber-200 bg-amber-50 text-amber-700", label: "Pending" };
}

export default function Dashboard({
  user,
  onHome,
  onAdmin,
  onUpgrade,
  onLogout,
}: {
  user: SessionUser;
  onHome: () => void;
  onAdmin: () => void;
  onUpgrade: () => void;
  onLogout: () => void;
}) {
  const [files, setFiles] = useState<FileItem[] | null>(null);
  const [stats, setStats] = useState({ totalFiles: 0, totalSize: 0, totalDownloads: 0, activeLinks: 0 });
  const [orders, setOrders] = useState<OrderItem[] | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  const [links, setLinks] = useState<ShareLinkItem[]>([]);

  // upload state
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressBytes, setProgressBytes] = useState({ done: 0, total: 0 });

  // multi-select (one link / one ZIP for many files)
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [linkName, setLinkName] = useState<string | null>(null); // non-null = "create link" dialog open

  // dialogs
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [expiryTarget, setExpiryTarget] = useState<ExpiryTarget | null>(null);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  // upload cancel
  const activeXhr = useRef<XMLHttpRequest | null>(null);
  const cancelled = useRef(false);
  // warn before closing the tab mid-upload (big files can still be resumed later)
  useEffect(() => {
    if (!uploading) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<FileItem | null>(null);
  const [linkDelete, setLinkDelete] = useState<ShareLinkItem | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<PasswordTarget | null>(null);
  const [passwordValue, setPasswordValue] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/files", { signal: controller.signal })
      .then((res) => {
        if (res.status === 401) {
          const err = new Error("unauthorized") as Error & { status?: number };
          err.status = 401;
          throw err;
        }
        return res.json();
      })
      .then((data) => {
        setFiles(data.files ?? []);
        setStats(data.stats ?? { totalFiles: 0, totalSize: 0, totalDownloads: 0, activeLinks: 0 });
      })
      .catch((err: Error & { status?: number }) => {
        if (err.name === "AbortError") return;
        if (err.status === 401) {
          onLogout();
          return;
        }
        toast.error("Could not load your files.");
        setFiles([]);
      });

    fetch("/api/payments", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { orders: [] }))
      .then((data) => setOrders(data.orders ?? []))
      .catch(() => setOrders([]));

    fetch("/api/collections", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { links: [] }))
      .then((data) => setLinks(data.links ?? []))
      .catch(() => {});

    return () => controller.abort();
  }, [refreshKey, onLogout]);

  /** Shows a ready link: copies it when the browser allows, otherwise offers a Copy button. */
  const announceLink = async (url: string, message: string) => {
    if (await copyText(url)) {
      toast.success(`${message} Link copied!`);
    } else {
      toast.success(message, {
        action: { label: "Copy link", onClick: () => void copyText(url) },
        duration: 15000,
      });
    }
  };

  /** Creates one share link for many files (or an uploaded folder). */
  const createLink = async (payload: {
    name?: string;
    isFolder?: boolean;
    items: Array<{ fileId: string; path?: string }>;
  }): Promise<boolean> => {
    const res = await fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Could not create the link.");
      return false;
    }
    const link: ShareLinkItem = data.collection;
    await announceLink(
      linkUrl(link.shareToken),
      link.isFolder
        ? `Folder "${link.name}" is shared — ${link.fileCount} file${link.fileCount === 1 ? "" : "s"}, one link.`
        : `One link for ${link.fileCount} file${link.fileCount === 1 ? "" : "s"} is ready.`
    );
    reload();
    return true;
  };

  /** Uploads files in batches with one progress bar; a folder upload also gets one share link. */
  const runUpload = async (items: UploadItem[], asFolder: boolean) => {
    if (uploading) {
      toast.info("Upload already in progress…");
      return;
    }
    if (items.length === 0) {
      toast.info(asFolder ? "This folder has no files." : "No files to upload.");
      return;
    }
    const plan = asFolder ? planFolderLink(items) : null;
    const toSend = plan ? plan.items : items;

    setUploading(true);
    setProgress(0);
    const totalBytes = toSend.reduce((s, i) => s + i.file.size, 0);
    let doneBytes = 0;
    const showProgress = (bytes: number) => {
      if (totalBytes <= 0) return;
      setProgress(Math.min(99, Math.round((bytes / totalBytes) * 100)));
      setProgressBytes({ done: Math.min(bytes, totalBytes), total: totalBytes });
    };
    showProgress(0);
    const saved: UploadedFile[] = [];
    const failed: UploadFailure[] = [];
    cancelled.current = false;
    // small files go together in a few requests; big ones in resumable 8 MB chunks
    const small = toSend.filter((i) => i.file.size < CHUNKED_FROM);
    const big = toSend.filter((i) => i.file.size >= CHUNKED_FROM);
    try {
      for (const batch of makeBatches(small)) {
        if (cancelled.current) break;
        const batchBytes = batch.reduce((s, i) => s + i.file.size, 0);
        try {
          const res = await sendBatch(
            batch,
            (fraction) => showProgress(doneBytes + fraction * batchBytes),
            (xhr) => (activeXhr.current = xhr)
          );
          if (res.status === 401) {
            onLogout();
            return;
          }
          saved.push(...res.files);
          if (res.failed.length > 0) failed.push(...res.failed);
          else if (res.status >= 400) {
            failed.push(...batch.map((b) => ({ name: b.file.name, reason: res.error || "Upload failed." })));
          }
        } catch {
          if (cancelled.current) break;
          failed.push(...batch.map((b) => ({ name: b.file.name, reason: "Network error during upload." })));
        }
        doneBytes += batchBytes;
      }

      for (const item of big) {
        if (cancelled.current) break;
        const base = doneBytes;
        try {
          const file = await uploadChunked(item, {
            onProgress: (bytes) => showProgress(base + bytes),
            onXhr: (xhr) => (activeXhr.current = xhr),
            isCancelled: () => cancelled.current,
            onResume: (from) =>
              toast.info(`Resuming "${item.file.name}" from ${formatBytes(from)} of ${formatBytes(item.file.size)}.`),
          });
          saved.push(file);
        } catch (err) {
          if (err instanceof UploadError && err.status === 401) {
            onLogout();
            return;
          }
          if (cancelled.current) break;
          failed.push({ name: item.file.name, reason: err instanceof Error ? err.message : "Upload failed." });
        }
        doneBytes = base + item.file.size;
      }
    } finally {
      activeXhr.current = null;
      setUploading(false);
      setProgress(0);
      setProgressBytes({ done: 0, total: 0 });
    }

    failed.slice(0, 3).forEach((f) => toast.error(`${f.name}: ${f.reason}`));
    if (failed.length > 3) toast.error(`${failed.length - 3} more files could not be uploaded.`);
    if (cancelled.current) {
      toast.info(
        saved.length > 0
          ? `Upload cancelled — ${saved.length} file${saved.length === 1 ? "" : "s"} that finished are kept in My files.`
          : "Upload cancelled."
      );
      if (saved.length > 0) reload();
      return;
    }
    if (saved.length === 0) return;
    reload();

    if (plan) {
      await createLink({
        name: plan.name,
        isFolder: true,
        items: saved.map((s) => ({ fileId: s.id, path: s.path })),
      });
    } else if (saved.length > 1) {
      toast.success(`${saved.length} files uploaded — stored forever.`, {
        description: "Share them all with a single link?",
        action: { label: "Create one link", onClick: () => void createLink({ items: saved.map((s) => ({ fileId: s.id })) }) },
        duration: 15000,
      });
    } else {
      toast.success("File uploaded — stored forever, never expiring.");
    }
  };

  const cancelUpload = () => {
    cancelled.current = true;
    activeXhr.current?.abort();
  };

  const deleteSelected = async () => {
    const ids = (files ?? []).filter((f) => selected.has(f.id)).map((f) => f.id);
    setBulkDeleteOpen(false);
    if (ids.length === 0) return;
    setFiles((prev) => prev?.filter((f) => !selected.has(f.id)) ?? prev);
    setSelected(new Set());
    const res = await fetch("/api/files/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) toast.error(data.error || "Delete failed.");
    else toast.success(`${data.deleted} file${data.deleted === 1 ? "" : "s"} deleted.`);
    reload();
  };

  const copyLink = async (file: FileItem) => {
    const url = `${window.location.origin}/?file=${file.shareToken}`;
    if (await copyText(url)) {
      toast.success(file.hasPassword ? "Share link copied — recipients will need the password." : "Share link copied!");
    } else {
      toast.error("Could not copy automatically. Link: " + url);
    }
  };

  /* ---------- multi-file selection ---------- */
  const toggleSelect = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const openCreateLink = () => {
    const chosen = (files ?? []).filter((f) => selected.has(f.id));
    if (chosen.length === 0) return;
    setLinkName(chosen.length === 1 ? chosen[0].name : `${chosen.length} files — ${formatDate(new Date().toISOString())}`);
  };

  const submitCreateLink = async () => {
    const ids = (files ?? []).filter((f) => selected.has(f.id)).map((f) => f.id);
    if (ids.length === 0 || linkName === null) return;
    const ok = await createLink({ name: linkName.trim(), items: ids.map((fileId) => ({ fileId })) });
    if (ok) {
      setLinkName(null);
      setSelected(new Set());
    }
  };

  const downloadSelected = () => {
    const ids = (files ?? []).filter((f) => selected.has(f.id)).map((f) => f.id);
    if (ids.length === 0) return;
    postDownload("/api/files/zip", "ids", ids);
    toast.success(`Preparing a ZIP of ${ids.length} file${ids.length === 1 ? "" : "s"} — the download starts shortly.`);
  };

  /* ---------- share links ---------- */
  const copyShareLink = async (l: ShareLinkItem) => {
    const url = linkUrl(l.shareToken);
    if (await copyText(url)) {
      toast.success(l.hasPassword ? "Link copied — recipients will need the password." : "Link copied!");
    } else {
      toast.error("Could not copy automatically. Link: " + url);
    }
  };

  const toggleLinkPublic = async (l: ShareLinkItem, next: boolean) => {
    setLinks((prev) => prev.map((x) => (x.id === l.id ? { ...x, isPublic: next } : x)));
    const res = await fetch(`/api/collections/${l.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPublic: next }),
    });
    if (!res.ok) {
      toast.error("Could not update sharing.");
      reload();
    } else {
      toast.success(next ? "Link is now active." : "Link disabled.");
    }
  };

  const deleteLink = async () => {
    if (!linkDelete) return;
    const target = linkDelete;
    setLinkDelete(null);
    setLinks((prev) => prev.filter((x) => x.id !== target.id));
    const res = await fetch(`/api/collections/${target.id}`, { method: "DELETE" });
    if (!res.ok) toast.error("Could not delete the link.");
    else toast.success("Link deleted — your files are still in My files.");
    reload();
  };

  const togglePublic = async (file: FileItem, next: boolean) => {
    setFiles((prev) => prev?.map((f) => (f.id === file.id ? { ...f, isPublic: next } : f)) ?? prev);
    const res = await fetch(`/api/files/${file.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPublic: next }),
    });
    if (!res.ok) {
      toast.error("Could not update sharing.");
      reload();
    } else {
      toast.success(next ? "Share link is now active." : "Share link disabled.");
    }
  };

  const renameFile = async () => {
    if (!renameTarget) return;
    const url = renameTarget.kind === "file" ? `/api/files/${renameTarget.id}` : `/api/collections/${renameTarget.id}`;
    const res = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: renameValue }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Rename failed.");
      return;
    }
    toast.success(renameTarget.kind === "file" ? "File renamed." : "Link renamed.");
    setRenameTarget(null);
    reload();
  };

  const savePassword = async () => {
    if (!passwordTarget) return;
    const pw = passwordValue.trim();
    if (pw && pw.length < 4) {
      toast.error("Password must be at least 4 characters.");
      return;
    }
    const endpoint =
      passwordTarget.kind === "file" ? `/api/files/${passwordTarget.id}` : `/api/collections/${passwordTarget.id}`;
    const res = await fetch(endpoint, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw || null }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Could not update password.");
      return;
    }
    toast.success(pw ? "Password protection enabled on the share link." : "Password protection removed.");
    setPasswordTarget(null);
    setPasswordValue("");
    reload();
  };

  const deleteFile = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setFiles((prev) => prev?.filter((f) => f.id !== target.id) ?? prev);
    const res = await fetch(`/api/files/${target.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Delete failed.");
    } else {
      toast.success("File deleted.");
    }
    reload();
  };

  const downloadFile = (file: FileItem) => {
    const a = document.createElement("a");
    a.href = `/api/files/${file.id}/download`;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const visible = useMemo(() => {
    const list = (files ?? []).filter((f) => f.name.toLowerCase().includes(search.trim().toLowerCase()));
    const sorted = [...list];
    switch (sort) {
      case "oldest":
        sorted.sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
        break;
      case "name":
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "size":
        sorted.sort((a, b) => b.size - a.size);
        break;
      case "downloads":
        sorted.sort((a, b) => b.downloads - a.downloads);
        break;
      default:
        sorted.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    }
    return sorted;
  }, [files, search, sort]);

  // only count selections that still exist (files may have been deleted meanwhile)
  const selectedCount = useMemo(() => (files ?? []).filter((f) => selected.has(f.id)).length, [files, selected]);
  const visibleSelected = visible.filter((f) => selected.has(f.id)).length;

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    onLogout();
  };

  const planLabel = user.planName || "Free";
  const latestOrder = orders && orders.length > 0 ? orders[0] : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <button className="flex items-center gap-2.5" onClick={onHome} aria-label="Back to home">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white">
              <Send className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight">FileDrop</span>
          </button>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={cn(
                "hidden gap-1.5 sm:inline-flex",
                user.planName
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-slate-50 text-slate-600"
              )}
            >
              <CreditCard className="h-3.5 w-3.5" /> {planLabel} plan
            </Badge>
            {user.role === "ADMIN" && (
              <Button variant="outline" size="sm" onClick={onAdmin}>
                <Shield className="h-4 w-4" /> Admin Panel
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-3 py-2">
                  <p className="text-sm font-medium">{user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </div>
                <DropdownMenuItem onClick={onHome}>
                  <LayoutDashboard className="h-4 w-4" /> Home page
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setChangePwOpen(true)}>
                  <KeyRound className="h-4 w-4" /> Change password
                </DropdownMenuItem>
                <DropdownMenuItem onClick={logout} variant="destructive">
                  <LogOut className="h-4 w-4" /> Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <h1 className="text-2xl font-bold tracking-tight">Hello, {user.name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload, share and manage your files. Everything is unlimited and stored forever.
        </p>

        {/* Stats + billing */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { icon: Files, label: "Total files", value: String(stats.totalFiles) },
            { icon: HardDrive, label: "Storage used", value: formatBytes(stats.totalSize) },
            { icon: Download, label: "Total downloads", value: String(stats.totalDownloads) },
            { icon: Link2, label: "Active links", value: String(stats.activeLinks) },
          ].map((s) => (
            <div key={s.label} className="flex items-center gap-4 rounded-2xl border bg-white p-5 shadow-sm">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <s.icon className="h-5 w-5" />
              </span>
              <div>
                <div className="text-xl font-bold">{s.value}</div>
                <div className="text-xs text-muted-foreground">{s.label}</div>
              </div>
            </div>
          ))}

          {/* Billing card */}
          <div className="rounded-2xl border bg-white p-5 shadow-sm sm:col-span-2 lg:col-span-1">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CreditCard className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm font-bold">
                  {planLabel} plan
                </div>
                {latestOrder ? (
                  (() => {
                    const meta = orderStatusMeta(latestOrder.status);
                    return (
                      <Badge variant="outline" className={cn("mt-0.5 gap-1 text-[10px]", meta.className)}>
                        <meta.icon className="h-3 w-3" />
                        Last order: {meta.label}
                      </Badge>
                    );
                  })()
                ) : (
                  <div className="text-xs text-muted-foreground">No upgrades yet</div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onUpgrade}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700"
            >
              {user.planName ? "Change plan" : "Upgrade plan"} →
            </button>
          </div>
        </div>

        {/* Pending order notice */}
        {latestOrder && latestOrder.status === "PENDING" && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Your <strong>{latestOrder.planName}</strong> upgrade ({currencySymbol(latestOrder.currency)}
              {latestOrder.amount}) is awaiting admin approval. It activates automatically once approved.
            </span>
          </div>
        )}

        {/* Upload zone */}
        <div
          className={cn(
            "mt-8 rounded-2xl border-2 border-dashed bg-white p-10 text-center transition-all",
            dragOver ? "border-emerald-500 bg-emerald-50/60 shadow-inner" : "border-slate-200 hover:border-emerald-300"
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            readDrop(e.dataTransfer)
              .then(({ items, hasFolder }) => runUpload(items, hasFolder))
              .catch(() => toast.error("Could not read the dropped folder."));
          }}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void runUpload(itemsFromFileList(e.target.files), false);
              e.target.value = "";
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="hidden"
            {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
            onChange={(e) => {
              if (e.target.files) void runUpload(itemsFromFileList(e.target.files), true);
              e.target.value = "";
            }}
          />
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <UploadCloud className="h-7 w-7" />
          </span>
          <h2 className="mt-4 text-lg font-semibold">
            {uploading ? "Uploading…" : "Drag & drop files or folders here"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Unlimited files · unlimited size · stored for unlimited time · a folder gets one share link
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button
              className="bg-emerald-600 text-white hover:bg-emerald-500"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
              Browse files
            </Button>
            <Button variant="outline" onClick={() => folderInputRef.current?.click()} disabled={uploading}>
              <FolderUp className="h-4 w-4" /> Upload folder
            </Button>
          </div>
          {uploading && (
            <div className="mx-auto mt-5 max-w-md">
              <Progress value={progress} className="h-2" />
              <div className="mt-2 flex items-center justify-center gap-3 text-xs text-muted-foreground">
                <span>
                  {progress}% · {formatBytes(progressBytes.done)} of {formatBytes(progressBytes.total)}
                </span>
                <button type="button" onClick={cancelUpload} className="font-medium text-red-600 hover:underline">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Files */}
        <div className="mt-10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-xl font-semibold">My files</h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="w-full pl-9 sm:w-64"
                  placeholder="Search files…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search files"
                />
              </div>
              <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                <SelectTrigger className="w-40" aria-label="Sort files">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Newest first</SelectItem>
                  <SelectItem value="oldest">Oldest first</SelectItem>
                  <SelectItem value="name">Name A→Z</SelectItem>
                  <SelectItem value="size">Largest first</SelectItem>
                  <SelectItem value="downloads">Most downloaded</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={reload} aria-label="Refresh file list">
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border bg-white shadow-sm">
            {files !== null && visible.length > 0 && (
              <div className="flex min-h-12 flex-wrap items-center gap-3 border-b bg-slate-50/80 px-4 py-2">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <Checkbox
                    checked={
                      visibleSelected === visible.length ? true : visibleSelected > 0 ? "indeterminate" : false
                    }
                    onCheckedChange={(v) =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        visible.forEach((f) => (v === true ? next.add(f.id) : next.delete(f.id)));
                        return next;
                      })
                    }
                    aria-label="Select all files"
                  />
                  {selectedCount > 0 ? (
                    <span className="font-medium">{selectedCount} selected</span>
                  ) : (
                    <span className="text-muted-foreground">Select files to share them with one link</span>
                  )}
                </label>
                {selectedCount > 0 && (
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={openCreateLink}>
                      <Link2 className="h-4 w-4" /> Create one link
                    </Button>
                    <Button size="sm" variant="outline" onClick={downloadSelected}>
                      <FileArchive className="h-4 w-4" /> Download ZIP
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={() => setBulkDeleteOpen(true)}
                    >
                      <Trash2 className="h-4 w-4" /> Delete
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setSelected(new Set())} aria-label="Clear selection">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            )}
            {files === null ? (
              <div className="divide-y">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-4 p-4">
                    <Skeleton className="h-10 w-10 rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-1/3" />
                      <Skeleton className="h-3 w-1/4" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visible.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <Files className="h-10 w-10 text-slate-300" />
                <h3 className="mt-3 font-semibold">
                  {files.length === 0 ? "No files yet" : "No files match your search"}
                </h3>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  {files.length === 0
                    ? "Upload your first file above — it will be stored forever with a share link you can copy anytime."
                    : "Try a different search term."}
                </p>
              </div>
            ) : (
              <ul className="max-h-[480px] divide-y overflow-y-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200">
                {visible.map((f) => (
                  <li
                    key={f.id}
                    className={cn(
                      "flex items-center gap-3 p-4 transition-colors hover:bg-slate-50",
                      selected.has(f.id) && "bg-emerald-50/60 hover:bg-emerald-50"
                    )}
                  >
                    <Checkbox
                      checked={selected.has(f.id)}
                      onCheckedChange={(v) => toggleSelect(f.id, v === true)}
                      aria-label={`Select ${f.name}`}
                    />
                    <KindIcon mime={f.mimeType} name={f.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium" title={f.name}>
                          {f.name}
                        </p>
                        {f.isPublic && (
                          <Badge variant="outline" className="hidden shrink-0 gap-1 border-emerald-200 bg-emerald-50 text-emerald-700 md:inline-flex">
                            <Globe className="h-3 w-3" /> Shared
                          </Badge>
                        )}
                        {f.hasPassword && (
                          <Badge variant="outline" className="hidden shrink-0 gap-1 border-slate-300 bg-slate-50 text-slate-600 md:inline-flex">
                            <Lock className="h-3 w-3" /> Password
                          </Badge>
                        )}
                        <ExpiryBadge expiresAt={f.expiresAt} />
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatBytes(f.size)} · {formatDate(f.createdAt)} · {f.downloads} download{f.downloads === 1 ? "" : "s"} · stored forever
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="hidden items-center gap-1.5 sm:flex" title={f.isPublic ? "Sharing on" : "Sharing off"}>
                        <Switch
                          checked={f.isPublic}
                          onCheckedChange={(v) => togglePublic(f, v)}
                          aria-label={`Toggle sharing for ${f.name}`}
                        />
                      </div>
                      <Button variant="ghost" size="icon" onClick={() => copyLink(f)} aria-label={`Copy share link for ${f.name}`}>
                        <Copy className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => downloadFile(f)} aria-label={`Download ${f.name}`}>
                        <Download className="h-4 w-4" />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`More actions for ${f.name}`}>
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          {canPreview(f.mimeType) && (
                            <DropdownMenuItem
                              onClick={() =>
                                setPreview({ name: f.name, mimeType: f.mimeType, downloadUrl: `/api/files/${f.id}/download` })
                              }
                            >
                              <Eye className="h-4 w-4" /> Preview
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onClick={() => {
                              setRenameTarget({ kind: "file", id: f.id });
                              setRenameValue(f.name);
                            }}
                          >
                            <Pencil className="h-4 w-4" /> Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setExpiryTarget({ kind: "file", id: f.id, name: f.name, expiresAt: f.expiresAt })}
                          >
                            <CalendarClock className="h-4 w-4" /> Link expiry
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              setPasswordTarget({ kind: "file", id: f.id, name: f.name, hasPassword: !!f.hasPassword });
                              setPasswordValue("");
                            }}
                          >
                            {f.hasPassword ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                            {f.hasPassword ? "Change / remove password" : "Protect with password"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDeleteTarget(f)}
                          >
                            <Trash2 className="h-4 w-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Multi-file / folder links */}
        {links.length > 0 && (
          <ShareLinks
            links={links}
            onCopy={copyShareLink}
            onToggle={toggleLinkPublic}
            onPassword={(l) => {
              setPasswordTarget({ kind: "link", id: l.id, name: l.name, hasPassword: l.hasPassword });
              setPasswordValue("");
            }}
            onDelete={setLinkDelete}
            onRename={(l) => {
              setRenameTarget({ kind: "link", id: l.id });
              setRenameValue(l.name);
            }}
            onExpiry={(l) => setExpiryTarget({ kind: "link", id: l.id, name: l.name, expiresAt: l.expiresAt })}
          />
        )}

        {/* Billing history */}
        {orders !== null && orders.length > 0 && (
          <div className="mt-10">
            <h2 className="text-xl font-semibold">Billing history</h2>
            <div className="mt-4 overflow-hidden rounded-2xl border bg-white shadow-sm">
              <ul className="divide-y">
                {orders.slice(0, 5).map((o) => {
                  const meta = orderStatusMeta(o.status);
                  return (
                    <li key={o.id} className="flex flex-wrap items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {o.planName} plan — {currencySymbol(o.currency)}
                          {o.amount}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(o.createdAt)} · {o.method === "RAZORPAY" ? "Razorpay" : "Manual"} ·{" "}
                          {o.txnRef ? `Ref: ${o.txnRef}` : "No reference yet"}
                        </p>
                      </div>
                      <Badge variant="outline" className={cn("gap-1", meta.className)}>
                        <meta.icon className="h-3 w-3" /> {meta.label}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} FileDrop — unlimited file sharing</span>
          <button className="hover:text-foreground" onClick={onHome}>
            ← Back to home
          </button>
        </div>
      </footer>

      {/* Rename dialog */}
      <Dialog open={!!renameTarget} onOpenChange={(v) => !v && setRenameTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{renameTarget?.kind === "link" ? "Rename link" : "Rename file"}</DialogTitle>
            <DialogDescription>
              {renameTarget?.kind === "link"
                ? "Recipients see this name (and the ZIP is named after it). The link itself stays the same."
                : "Choose a new name. The share link keeps working."}
            </DialogDescription>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && renameFile()}
            maxLength={renameTarget?.kind === "link" ? 120 : 200}
            aria-label="New name"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={renameFile}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Password dialog */}
      <Dialog open={!!passwordTarget} onOpenChange={(v) => !v && setPasswordTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-4 w-4" /> Password-protect share link
            </DialogTitle>
            <DialogDescription>
              {passwordTarget?.hasPassword
                ? "This file is currently protected. Enter a new password to change it, or leave empty and save to remove protection."
                : "Visitors must enter this password before downloading."}
            </DialogDescription>
          </DialogHeader>
          <Input
            type="text"
            placeholder={passwordTarget?.hasPassword ? "New password (empty = remove)" : "Enter password (min 4 chars)"}
            value={passwordValue}
            onChange={(e) => setPasswordValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && savePassword()}
            aria-label="Share password"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasswordTarget(null)}>
              Cancel
            </Button>
            <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={savePassword}>
              {passwordTarget?.hasPassword ? "Update password" : "Protect file"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create one link for the selected files */}
      <Dialog open={linkName !== null} onOpenChange={(v) => !v && setLinkName(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Link2 className="h-4 w-4" /> One link for {selectedCount} file{selectedCount === 1 ? "" : "s"}
            </DialogTitle>
            <DialogDescription>
              Recipients see all files on one page and can download them together as a ZIP.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={linkName ?? ""}
            onChange={(e) => setLinkName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitCreateLink()}
            placeholder="Link name (shown to recipients)"
            maxLength={120}
            aria-label="Link name"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkName(null)}>
              Cancel
            </Button>
            <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={submitCreateLink}>
              Create & copy link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete link confirm */}
      <AlertDialog open={!!linkDelete} onOpenChange={(v) => !v && setLinkDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this link?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{linkDelete?.name}&rdquo; will stop working. The {linkDelete?.fileCount} file
              {linkDelete?.fileCount === 1 ? "" : "s"} in it stay in My files.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-500" onClick={deleteLink}>
              Delete link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PreviewDialog target={preview} onClose={() => setPreview(null)} />
      <ChangePasswordDialog open={changePwOpen} onOpenChange={setChangePwOpen} />
      <ExpiryDialog target={expiryTarget} onClose={() => setExpiryTarget(null)} onSaved={reload} />

      {/* Delete selected files confirm */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selectedCount} file{selectedCount === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              They will be permanently removed, their share links stop working and they are taken out of any multi-file
              links. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-500" onClick={deleteSelected}>
              Delete {selectedCount} file{selectedCount === 1 ? "" : "s"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{deleteTarget?.name}&rdquo; will be permanently removed and its share link will stop working. It is
              also removed from any multi-file links. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-500" onClick={deleteFile}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
