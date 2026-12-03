"use client";

import {
  File,
  FileText,
  FileCode,
  FileSpreadsheet,
  FileArchive,
  Image as ImageIcon,
  Film,
  Music,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { fileKind } from "./types";

const ICONS: Record<string, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  audio: Music,
  pdf: FileText,
  archive: FileArchive,
  code: FileCode,
  sheet: FileSpreadsheet,
  doc: FileText,
  file: File,
};

const COLORS: Record<string, string> = {
  image: "bg-emerald-50 text-emerald-600 border-emerald-100",
  video: "bg-orange-50 text-orange-500 border-orange-100",
  audio: "bg-fuchsia-50 text-fuchsia-500 border-fuchsia-100",
  pdf: "bg-red-50 text-red-500 border-red-100",
  archive: "bg-amber-50 text-amber-500 border-amber-100",
  code: "bg-teal-50 text-teal-600 border-teal-100",
  sheet: "bg-green-50 text-green-600 border-green-100",
  doc: "bg-sky-50 text-sky-600 border-sky-100",
  file: "bg-slate-100 text-slate-500 border-slate-200",
};

export function KindIcon({
  mime,
  name,
  iconClass = "h-5 w-5",
}: {
  mime: string;
  name: string;
  iconClass?: string;
}) {
  const kind = fileKind(mime, name);
  const Icon = ICONS[kind] ?? File;
  return (
    <span
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${COLORS[kind]}`}
      aria-hidden="true"
    >
      <Icon className={iconClass} />
    </span>
  );
}
