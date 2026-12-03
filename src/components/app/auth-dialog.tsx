"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Send, MailCheck } from "lucide-react";
import { toast } from "sonner";
import type { SessionUser } from "./types";

type Mode = "login" | "register";

export default function AuthDialog({
  open,
  mode,
  onOpenChange,
  onModeChange,
  onAuthed,
}: {
  open: boolean;
  mode: Mode;
  onOpenChange: (v: boolean) => void;
  onModeChange: (m: Mode) => void;
  onAuthed: (user: SessionUser) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [regClosed, setRegClosed] = useState(false);
  const [verifyPending, setVerifyPending] = useState<null | { emailSent: boolean }>(null);

  // Check public settings when the dialog opens
  useEffect(() => {
    if (!open) return;
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setRegClosed(d?.settings?.allowRegistration === false))
      .catch(() => {});
  }, [open]);

  const reset = () => {
    setName("");
    setEmail("");
    setPassword("");
  };

  const submit = async (m: Mode) => {
    setBusy(true);
    try {
      const endpoint = m === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = m === "login" ? { email, password } : { name, email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Something went wrong.");
        return;
      }
      if (m === "register" && data.needsVerification) {
        setVerifyPending({ emailSent: !!data.emailSent });
        reset();
        return;
      }
      toast.success(m === "login" ? `Welcome back, ${data.user.name}!` : `Account created — welcome, ${data.user.name}!`);
      reset();
      onOpenChange(false);
      onAuthed(data.user as SessionUser);
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white">
              <Send className="h-5 w-5" />
            </span>
            <DialogTitle className="text-xl">
              File<span className="text-emerald-600">Drop</span>
            </DialogTitle>
          </div>
          <DialogDescription>
            Sign in to send unlimited files with unlimited storage, forever.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(v) => onModeChange(v as Mode)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="login">Login</TabsTrigger>
            <TabsTrigger value="register">Register</TabsTrigger>
          </TabsList>

          <TabsContent value="login" className="mt-4">
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                submit("login");
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="login-password">Password</Label>
                <Input
                  id="login-password"
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" disabled={busy} className="w-full bg-emerald-600 text-white hover:bg-emerald-500">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Login"}
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="register" className="mt-4">
            {regClosed ? (
              <div className="space-y-3 py-6 text-center">
                <p className="text-sm font-medium">Registrations are currently closed.</p>
                <p className="text-xs text-muted-foreground">
                  The administrator has disabled new sign-ups. Please check back later.
                </p>
              </div>
            ) : verifyPending ? (
              <div className="space-y-4 py-4 text-center">
                <MailCheck className="mx-auto h-10 w-10 text-emerald-600" />
                <p className="text-sm font-medium">Almost done — verify your email</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {verifyPending.emailSent
                    ? "We sent a verification link to your email address. Open it to activate your account."
                    : "Email delivery is not configured, so the administrator will verify your account manually (or share a verification link with you). You can try logging in once verified."}
                </p>
                <Button className="w-full bg-emerald-600 text-white hover:bg-emerald-500" onClick={() => {
                  setVerifyPending(null);
                  onOpenChange(false);
                }}>
                  Got it
                </Button>
              </div>
            ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                submit("register");
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="reg-name">Full name</Label>
                <Input
                  id="reg-name"
                  placeholder="Rahul Sharma"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reg-email">Email</Label>
                <Input
                  id="reg-email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reg-password">Password</Label>
                <Input
                  id="reg-password"
                  type="password"
                  placeholder="Minimum 6 characters"
                  autoComplete="new-password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" disabled={busy} className="w-full bg-emerald-600 text-white hover:bg-emerald-500">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create Free Account"}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Free forever: unlimited files · unlimited storage · unlimited time
              </p>
            </form>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
