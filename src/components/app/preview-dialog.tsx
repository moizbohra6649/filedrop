"use client";

import { Download, ExternalLink } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { previewKind, previewUrl } from "@/lib/preview";

export type PreviewTarget = { name: string; mimeType: string; downloadUrl: string };

/** Inline media for a previewable file (image / video / audio / PDF). */
export function PreviewMedia({ target, dark = false }: { target: PreviewTarget; dark?: boolean }) {
  const kind = previewKind(target.mimeType);
  const src = previewUrl(target.downloadUrl);
  const frame = dark ? "border-slate-800 bg-black/40" : "border-slate-200 bg-slate-100";
  if (kind === "image") {
    return (
      <div className={`flex max-h-[65vh] items-center justify-center overflow-hidden rounded-xl border ${frame}`}>
        <img src={src} alt={target.name} className="max-h-[65vh] w-auto max-w-full object-contain" />
      </div>
    );
  }
  if (kind === "video") {
    return (
      <video src={src} controls preload="metadata" className={`max-h-[65vh] w-full rounded-xl border bg-black ${frame}`}>
        Your browser cannot play this video.
      </video>
    );
  }
  if (kind === "audio") {
    return <audio src={src} controls preload="metadata" className="w-full" />;
  }
  if (kind === "pdf") {
    return <iframe src={src} title={target.name} className={`h-[65vh] w-full rounded-xl border ${frame}`} />;
  }
  return null;
}

/** Dialog that previews a file without downloading it. */
export default function PreviewDialog({
  target,
  onClose,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        {target && (
          <>
            <DialogHeader>
              <DialogTitle className="truncate pr-6" title={target.name}>
                {target.name}
              </DialogTitle>
              <DialogDescription>Preview — nothing is downloaded until you click Download.</DialogDescription>
            </DialogHeader>
            <PreviewMedia target={target} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" asChild>
                <a href={previewUrl(target.downloadUrl)} target="_blank" rel="noopener">
                  <ExternalLink className="h-4 w-4" /> Open in new tab
                </a>
              </Button>
              <Button className="bg-emerald-600 text-white hover:bg-emerald-500" asChild>
                <a href={target.downloadUrl} download>
                  <Download className="h-4 w-4" /> Download
                </a>
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
