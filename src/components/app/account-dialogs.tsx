"use client";

import { useState } from "react";
import { CalendarClock, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isExpired } from "@/lib/preview";

/* ---------------- Change password ---------------- */

export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const close = (v: boolean) => {
    if (!v) {
      setCurrent("");
      setNext("");
      setConfirm("");
    }
    onOpenChange(v);
  };

  const save = async () => {
    if (next.length < 6) return toast.error("New password must be at least 6 characters.");
    if (next !== confirm) return toast.error("The new passwords do not match.");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Could not change the password.");
        return;
      }
      toast.success("Password changed.");
      close(false);
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4" /> Change password
          </DialogTitle>
          <DialogDescription>Use at least 6 characters.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="pw-current">Current password</Label>
            <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw-new">New password</Label>
            <Input id="pw-new" type="password" autoComplete="new-password" minLength={6} value={next} onChange={(e) => setNext(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw-confirm">Repeat new password</Label>
            <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy} className="bg-emerald-600 text-white hover:bg-emerald-500">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Change password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Share-link expiry ---------------- */

export type ExpiryTarget = { kind: "file" | "link"; id: string; name: string; expiresAt: string | null };

const PRESETS: Array<{ value: string; label: string; ms: number }> = [
  { value: "1d", label: "1 day", ms: 24 * 60 * 60 * 1000 },
  { value: "7d", label: "7 days", ms: 7 * 24 * 60 * 60 * 1000 },
  { value: "30d", label: "30 days", ms: 30 * 24 * 60 * 60 * 1000 },
];

/** "2026-12-10T18:30" for <input type="datetime-local"> in the user's own time zone. */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatExpiry(expiresAt: string) {
  return new Date(expiresAt).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ExpiryDialog({
  target,
  onClose,
  onSaved,
}: {
  target: ExpiryTarget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        {/* keyed so the form resets for every file/link */}
        {target && <ExpiryForm key={`${target.kind}-${target.id}`} target={target} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function ExpiryForm({ target, onClose, onSaved }: { target: ExpiryTarget; onClose: () => void; onSaved: () => void }) {
  const [choice, setChoice] = useState(target.expiresAt ? "custom" : "never");
  const [custom, setCustom] = useState(
    toLocalInput(target.expiresAt ? new Date(target.expiresAt) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  );
  const [busy, setBusy] = useState(false);

  const save = async () => {
    let expiresAt: string | null = null;
    if (choice === "custom") {
      const d = new Date(custom);
      if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
        toast.error("Pick a date and time in the future.");
        return;
      }
      expiresAt = d.toISOString();
    } else if (choice !== "never") {
      expiresAt = new Date(Date.now() + PRESETS.find((p) => p.value === choice)!.ms).toISOString();
    }
    setBusy(true);
    try {
      const url = target.kind === "file" ? `/api/files/${target.id}` : `/api/collections/${target.id}`;
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresAt }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Could not save the expiry.");
        return;
      }
      toast.success(expiresAt ? `Link expires on ${formatExpiry(expiresAt)}.` : "Link never expires now.");
      onSaved();
      onClose();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4" /> Link expiry
        </DialogTitle>
        <DialogDescription>
          After this time the share link of &ldquo;{target.name}&rdquo; stops working. Your file stays in your account.
          {target.expiresAt && (
            <span className="mt-1 block font-medium">
              {isExpired(target.expiresAt) ? "Expired on " : "Currently expires on "}
              {formatExpiry(target.expiresAt)}
            </span>
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="expiry-choice">Link works for</Label>
          <select
            id="expiry-choice"
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="never">Forever (never expires)</option>
            {PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label} from now
              </option>
            ))}
            <option value="custom">Until a date I choose…</option>
          </select>
        </div>
        {choice === "custom" && (
          <div className="space-y-1.5">
            <Label htmlFor="expiry-date">Expires at</Label>
            <Input
              id="expiry-date"
              type="datetime-local"
              value={custom}
              min={toLocalInput(new Date())}
              onChange={(e) => setCustom(e.target.value)}
            />
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={save} disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </Button>
      </DialogFooter>
    </>
  );
}
