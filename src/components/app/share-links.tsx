"use client";

import {
  CalendarClock,
  Copy,
  Download,
  ExternalLink,
  Files,
  FolderOpen,
  Lock,
  LockOpen,
  MoreVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isExpired } from "@/lib/preview";
import { formatExpiry } from "./account-dialogs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatBytes, formatDate, type ShareLinkItem } from "./types";

export const linkUrl = (token: string) => `${window.location.origin}/?c=${token}`;

/** Small badge for a share link's expiry (nothing when it never expires). */
export function ExpiryBadge({ expiresAt }: { expiresAt: string | null }) {
  if (!expiresAt) return null;
  const expired = isExpired(expiresAt);
  return (
    <Badge
      variant="outline"
      title={`${expired ? "Expired" : "Expires"} ${formatExpiry(expiresAt)}`}
      className={cn(
        "hidden shrink-0 gap-1 md:inline-flex",
        expired ? "border-red-200 bg-red-50 text-red-600" : "border-amber-200 bg-amber-50 text-amber-700"
      )}
    >
      <CalendarClock className="h-3 w-3" />
      {expired ? "Link expired" : `Until ${formatDate(expiresAt)}`}
    </Badge>
  );
}

/** Dashboard list of multi-file / folder share links. */
export default function ShareLinks({
  links,
  onCopy,
  onToggle,
  onPassword,
  onDelete,
  onRename,
  onExpiry,
}: {
  links: ShareLinkItem[];
  onCopy: (link: ShareLinkItem) => void;
  onToggle: (link: ShareLinkItem, next: boolean) => void;
  onPassword: (link: ShareLinkItem) => void;
  onDelete: (link: ShareLinkItem) => void;
  onRename: (link: ShareLinkItem) => void;
  onExpiry: (link: ShareLinkItem) => void;
}) {
  return (
    <div className="mt-10">
      <h2 className="text-xl font-semibold">Share links</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        One link for many files or a whole folder — recipients can download everything as a single ZIP.
      </p>
      <div className="mt-4 overflow-hidden rounded-2xl border bg-white shadow-sm">
        <ul className="max-h-[420px] divide-y overflow-y-auto">
          {links.map((l) => (
            <li key={l.id} className="flex items-center gap-3 p-4 transition-colors hover:bg-slate-50">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                {l.isFolder ? <FolderOpen className="h-5 w-5" /> : <Files className="h-5 w-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-medium" title={l.name}>
                    {l.name}
                  </p>
                  {l.hasPassword && (
                    <Badge variant="outline" className="hidden shrink-0 gap-1 border-slate-300 bg-slate-50 text-slate-600 md:inline-flex">
                      <Lock className="h-3 w-3" /> Password
                    </Badge>
                  )}
                  {!l.isPublic && (
                    <Badge variant="outline" className="hidden shrink-0 border-red-200 bg-red-50 text-red-600 md:inline-flex">
                      Off
                    </Badge>
                  )}
                  <ExpiryBadge expiresAt={l.expiresAt} />
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {l.isFolder ? "Folder" : "Files"} · {l.fileCount} file{l.fileCount === 1 ? "" : "s"} ·{" "}
                  {formatBytes(l.totalSize)} · {formatDate(l.createdAt)} · {l.downloads} ZIP download
                  {l.downloads === 1 ? "" : "s"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <div className="hidden items-center sm:flex" title={l.isPublic ? "Sharing on" : "Sharing off"}>
                  <Switch
                    checked={l.isPublic}
                    onCheckedChange={(v) => onToggle(l, v)}
                    aria-label={`Toggle sharing for ${l.name}`}
                  />
                </div>
                <Button variant="ghost" size="icon" onClick={() => onCopy(l)} aria-label={`Copy link for ${l.name}`}>
                  <Copy className="h-4 w-4" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`More actions for ${l.name}`}>
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem onClick={() => window.open(linkUrl(l.shareToken), "_blank", "noopener")}>
                      <ExternalLink className="h-4 w-4" /> Open share page
                    </DropdownMenuItem>
                    {!l.hasPassword && l.isPublic && !isExpired(l.expiresAt) && (
                      <DropdownMenuItem asChild>
                        <a href={`/api/c/${l.shareToken}/zip`} download>
                          <Download className="h-4 w-4" /> Download all (ZIP)
                        </a>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => onRename(l)}>
                      <Pencil className="h-4 w-4" /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onPassword(l)}>
                      {l.hasPassword ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                      {l.hasPassword ? "Change / remove password" : "Protect with password"}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onExpiry(l)}>
                      <CalendarClock className="h-4 w-4" /> Link expiry
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => onDelete(l)}>
                      <Trash2 className="h-4 w-4" /> Delete link
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
