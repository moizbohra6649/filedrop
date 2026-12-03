"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CalendarDays, Download, Eye, FileArchive, Files, FolderOpen, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KindIcon } from "./file-icon";
import { formatBytes, formatDate } from "./types";
import PreviewDialog, { type PreviewTarget } from "./preview-dialog";
import { formatExpiry } from "./account-dialogs";
import { canPreview } from "@/lib/preview";
import {
  PasswordGate,
  SharePageShell,
  ShareErrorCard,
  ShareLoading,
  shareErrorFor,
  type ShareError,
} from "./shared-file";

type SharedCollection = {
  name: string;
  isFolder: boolean;
  ownerName: string;
  createdAt: string;
  expiresAt: string | null;
  downloads: number;
  fileCount: number;
  totalSize: number;
  zipUrl: string;
  files: Array<{ id: string; path: string; size: number; mimeType: string; downloadUrl: string }>;
};

function CollectionCard({ data }: { data: SharedCollection }) {
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  // group files by their folder so a shared folder reads like a folder
  const groups = useMemo(() => {
    const map = new Map<string, SharedCollection["files"]>();
    for (const f of data.files) {
      const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
      if (!map.has(dir)) map.set(dir, []);
      map.get(dir)!.push(f);
    }
    return [...map.entries()];
  }, [data.files]);

  return (
    <div className="w-full max-w-2xl rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl sm:p-8">
      <div className="flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
          {data.isFolder ? <FolderOpen className="h-7 w-7" /> : <Files className="h-7 w-7" />}
        </span>
        <h1 className="mt-4 break-all text-xl font-semibold leading-snug">{data.name}</h1>
        <p className="mt-1 text-sm text-slate-400">
          {data.fileCount} file{data.fileCount === 1 ? "" : "s"} · {formatBytes(data.totalSize)}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <User className="h-3.5 w-3.5 text-emerald-400" /> Shared by{" "}
            <span className="font-medium text-white">{data.ownerName}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-emerald-400" /> {formatDate(data.createdAt)}
          </span>
          {data.expiresAt && (
            <span className="flex items-center gap-1.5 text-amber-300">
              <CalendarClock className="h-3.5 w-3.5" /> Available until {formatExpiry(data.expiresAt)}
            </span>
          )}
        </div>

        {data.fileCount > 0 ? (
          <Button asChild className="mt-6 h-12 w-full bg-emerald-500 text-base font-semibold text-white hover:bg-emerald-400">
            <a href={data.zipUrl} download>
              <FileArchive className="h-5 w-5" /> Download all ({formatBytes(data.totalSize)}, ZIP)
            </a>
          </Button>
        ) : (
          <p className="mt-6 text-sm text-slate-400">The owner removed all files from this link.</p>
        )}
        {data.isFolder && data.fileCount > 0 && (
          <p className="mt-2 text-xs text-slate-500">The ZIP keeps the original folder structure.</p>
        )}
      </div>

      {data.fileCount > 0 && (
        <div className="mt-6 max-h-[420px] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/60 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-700">
          {groups.map(([dir, files]) => (
            <div key={dir || "."}>
              {dir && (
                <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-800 bg-slate-900/95 px-4 py-2 text-xs font-medium text-amber-200 backdrop-blur">
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate" title={dir}>
                    {dir}
                  </span>
                </div>
              )}
              <ul className="divide-y divide-slate-800/80">
                {files.map((f) => {
                  const name = f.path.split("/").pop() || f.path;
                  return (
                    <li key={f.id} className="flex items-center gap-3 px-4 py-2.5">
                      <KindIcon mime={f.mimeType} name={name} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm" title={name}>
                          {name}
                        </p>
                        <p className="text-xs text-slate-500">{formatBytes(f.size)}</p>
                      </div>
                      {canPreview(f.mimeType) && (
                        <button
                          type="button"
                          onClick={() => setPreview({ name, mimeType: f.mimeType, downloadUrl: f.downloadUrl })}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                          aria-label={`Preview ${name}`}
                          title="Preview"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      )}
                      <a
                        href={f.downloadUrl}
                        download
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                        aria-label={`Download ${name}`}
                        title="Download this file"
                      >
                        <Download className="h-4 w-4" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      <p className="mt-4 text-center text-xs text-slate-500">Shared securely via FileDrop</p>
      <PreviewDialog target={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

/** Public page for a multi-file / folder link (/?c=<token>). */
export default function SharedCollectionView({ token }: { token: string }) {
  const [data, setData] = useState<SharedCollection | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [error, setError] = useState<ShareError | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/c/${token}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) setError(shareErrorFor(res.status, body.error, "link"));
        else if (body.requiresPassword) setNeedsPassword(true);
        else setData(body.collection);
      })
      .catch(() => setError({ title: "Network error", msg: "Could not reach the server. Please try again." }))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <SharePageShell>
      {loading ? (
        <ShareLoading />
      ) : error ? (
        <ShareErrorCard error={error} />
      ) : needsPassword && !data ? (
        <PasswordGate<{ collection: SharedCollection }>
          unlockUrl={`/api/c/${token}/unlock`}
          what="link"
          onUnlocked={(d) => {
            setData(d.collection);
            setNeedsPassword(false);
          }}
        />
      ) : data ? (
        <CollectionCard data={data} />
      ) : null}
    </SharePageShell>
  );
}
