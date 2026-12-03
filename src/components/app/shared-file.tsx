"use client";

import { useEffect, useState } from "react";
import {
  Send,
  Download,
  CalendarDays,
  User,
  FileX,
  Link2Off,
  Hourglass,
  Loader2,
  ShieldCheck,
  Lock,
  KeyRound,
  CalendarClock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { KindIcon } from "./file-icon";
import { formatBytes, formatDate } from "./types";
import { PreviewMedia } from "./preview-dialog";
import { formatExpiry } from "./account-dialogs";
import { canPreview } from "@/lib/preview";

type SharedInfo = {
  name: string;
  size: number;
  mimeType: string;
  downloads: number;
  createdAt: string;
  expiresAt?: string | null;
  ownerName: string;
  downloadUrl: string;
};

function FileCard({ info }: { info: SharedInfo }) {
  const previewable = canPreview(info.mimeType);
  return (
    <div className={`w-full ${previewable ? "max-w-2xl" : "max-w-md"} rounded-3xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl`}>
      <div className="flex flex-col items-center text-center">
        <KindIcon mime={info.mimeType} name={info.name} iconClass="h-7 w-7" />
        <h1 className="mt-4 break-all text-lg font-semibold leading-snug">{info.name}</h1>
        <p className="mt-1 text-sm text-slate-400">{formatBytes(info.size)}</p>

        {previewable && (
          <div className="mt-6 w-full">
            <PreviewMedia dark target={{ name: info.name, mimeType: info.mimeType, downloadUrl: info.downloadUrl }} />
          </div>
        )}

        <div className="mt-6 w-full space-y-2 rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-sm">
          <div className="flex items-center gap-2.5 text-slate-300">
            <User className="h-4 w-4 text-emerald-400" /> Shared by <span className="font-medium text-white">{info.ownerName}</span>
          </div>
          <div className="flex items-center gap-2.5 text-slate-300">
            <CalendarDays className="h-4 w-4 text-emerald-400" /> Uploaded on {formatDate(info.createdAt)}
          </div>
          <div className="flex items-center gap-2.5 text-slate-300">
            <Download className="h-4 w-4 text-emerald-400" /> {info.downloads} download{info.downloads === 1 ? "" : "s"} so far
          </div>
          {info.expiresAt ? (
            <div className="flex items-center gap-2.5 text-slate-300">
              <CalendarClock className="h-4 w-4 text-amber-400" /> Link available until {formatExpiry(info.expiresAt)}
            </div>
          ) : (
            <div className="flex items-center gap-2.5 text-slate-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" /> Stored forever — never expires
            </div>
          )}
        </div>

        <Button asChild className="mt-6 h-12 w-full bg-emerald-500 text-base font-semibold text-white hover:bg-emerald-400">
          <a href={info.downloadUrl} download>
            <Download className="h-5 w-5" /> Download file
          </a>
        </Button>

        <p className="mt-4 text-xs text-slate-500">Shared securely via FileDrop</p>
      </div>
    </div>
  );
}

/** Password screen for protected links; posts to `unlockUrl` and hands the JSON answer to onUnlocked. */
export function PasswordGate<T>({
  unlockUrl,
  what = "file",
  onUnlocked,
}: {
  unlockUrl: string;
  what?: string;
  onUnlocked: (data: T) => void;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const unlock = async () => {
    if (!password.trim()) {
      setErr("Please enter the password.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(unlockUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "Incorrect password.");
        return;
      }
      onUnlocked(data as T);
    } catch {
      setErr("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl">
      <div className="flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
          <Lock className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-xl font-bold">Password-protected {what}</h1>
        <p className="mt-2 text-sm text-slate-400">
          The sender secured this {what} with a password. Enter it to continue.
        </p>

        <div className="mt-6 w-full space-y-3">
          <Input
            type="password"
            placeholder="Enter password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && unlock()}
            aria-label="File password"
            className="border-slate-700 bg-slate-950/60 text-white placeholder:text-slate-500"
          />
          {err && <p className="text-sm text-red-400">{err}</p>}
          <Button
            className="h-12 w-full bg-emerald-500 text-base font-semibold text-white hover:bg-emerald-400"
            onClick={unlock}
            disabled={busy}
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <KeyRound className="h-5 w-5" />}
            Unlock & download
          </Button>
        </div>

        <p className="mt-4 text-xs text-slate-500">Shared securely via FileDrop</p>
      </div>
    </div>
  );
}

export type ShareError = { title: string; msg: string };

/** Maps an API error response to a friendly title + message. */
export function shareErrorFor(status: number, apiError: string | undefined, what: string): ShareError {
  const map: Record<number, ShareError> = {
    404: { title: "Link invalid", msg: apiError || `This ${what} does not exist or was removed by its owner.` },
    403: { title: "Sharing disabled", msg: apiError || `The owner has turned off sharing for this ${what}.` },
    410: { title: "Link expired", msg: apiError || `This ${what} is no longer available.` },
  };
  return map[status] ?? { title: "Something went wrong", msg: apiError || `Could not load this ${what}.` };
}

/** Dark page frame (header + centered content) used by all public share pages. */
export function SharePageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-white">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -top-40 left-1/2 h-[420px] w-[700px] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-[120px]" />
      </div>

      {/* Header — plain <a> so the app reloads out of share mode */}
      <header className="relative z-10 border-b border-white/10">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <a href="/" className="flex items-center gap-2.5" aria-label="FileDrop home">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white">
              <Send className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold">FileDrop</span>
          </a>
          <a href="/" className="text-sm text-slate-300 hover:text-white">
            What is FileDrop? →
          </a>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex max-w-5xl flex-1 items-center justify-center px-4 py-16">
        {children}
      </main>
    </div>
  );
}

export function ShareLoading() {
  return (
    <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/70 p-8 shadow-2xl">
      <div className="flex flex-col items-center gap-4">
        <Skeleton className="h-16 w-16 rounded-2xl bg-slate-800" />
        <Skeleton className="h-6 w-3/4 bg-slate-800" />
        <Skeleton className="h-4 w-1/2 bg-slate-800" />
        <Skeleton className="mt-4 h-11 w-full bg-slate-800" />
      </div>
    </div>
  );
}

export function ShareErrorCard({ error }: { error: ShareError }) {
  return (
    <div className="w-full max-w-md rounded-3xl border border-red-500/30 bg-slate-900/70 p-8 text-center shadow-2xl">
      {error.title === "Sharing disabled" ? (
        <Link2Off className="mx-auto h-12 w-12 text-red-400" />
      ) : error.title === "Link expired" ? (
        <Hourglass className="mx-auto h-12 w-12 text-red-400" />
      ) : (
        <FileX className="mx-auto h-12 w-12 text-red-400" />
      )}
      <h1 className="mt-4 text-xl font-bold">{error.title}</h1>
      <p className="mt-2 text-sm text-slate-400">{error.msg}</p>
      <a href="/" className="mt-6 inline-block">
        <Button variant="outline" className="border-slate-700 bg-transparent text-white hover:bg-white/10">
          Send files with FileDrop
        </Button>
      </a>
    </div>
  );
}

export default function SharedFileView({ token }: { token: string }) {
  const [info, setInfo] = useState<SharedInfo | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [error, setError] = useState<ShareError | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/share/${token}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(shareErrorFor(res.status, data.error, "file"));
        } else if (data.requiresPassword) {
          setNeedsPassword(true);
        } else {
          setInfo(data.file);
        }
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
      ) : needsPassword && !info ? (
        <PasswordGate<{ file: SharedInfo }>
          unlockUrl={`/api/share/${token}/unlock`}
          onUnlocked={(d) => {
            setInfo(d.file);
            setNeedsPassword(false);
          }}
        />
      ) : info ? (
        <FileCard info={info} />
      ) : null}
    </SharePageShell>
  );
}
