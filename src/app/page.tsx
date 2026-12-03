"use client";

import { useCallback, useEffect, useState } from "react";
import { Send, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import Landing from "@/components/app/landing";
import AuthDialog from "@/components/app/auth-dialog";
import Dashboard from "@/components/app/dashboard";
import AdminPanel from "@/components/app/admin-panel";
import SharedFileView from "@/components/app/shared-file";
import SharedCollectionView from "@/components/app/shared-collection";
import { Button } from "@/components/ui/button";
import type { SessionUser } from "@/components/app/types";

type View = "landing" | "dashboard" | "admin";
type AuthMode = "login" | "register";

function BootScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 text-white">
      <span className="flex h-12 w-12 animate-pulse items-center justify-center rounded-2xl bg-emerald-500">
        <Send className="h-6 w-6" />
      </span>
      <p className="text-sm text-slate-400">Loading FileDrop…</p>
    </div>
  );
}

/** Email verification result screen for /?verify=<token> links */
function EmailVerifyView({ token, onDone }: { token: string; onDone: () => void }) {
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setMessage(data.error || "Verification failed.");
          setState("fail");
        } else {
          setMessage(data.email || "");
          setState("ok");
        }
      })
      .catch(() => {
        setMessage("Network error. Please try again.");
        setState("fail");
      });
  }, [token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900/70 p-8 text-center text-white shadow-2xl">
        {state === "loading" ? (
          <Loader2 className="mx-auto h-12 w-12 animate-spin text-emerald-400" />
        ) : state === "ok" ? (
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
        ) : (
          <XCircle className="mx-auto h-12 w-12 text-red-400" />
        )}
        <h1 className="mt-4 text-xl font-bold">
          {state === "loading" ? "Verifying…" : state === "ok" ? "Email verified!" : "Verification failed"}
        </h1>
        {state !== "loading" && message && <p className="mt-2 text-sm text-slate-400">{message}</p>}
        {state === "ok" && <p className="mt-1 text-xs text-slate-500">You can log in now.</p>}
        <Button className="mt-6 bg-emerald-500 text-white hover:bg-emerald-400" onClick={onDone}>
          Continue to login
        </Button>
      </div>
    </div>
  );
}

export default function Page() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [view, setView] = useState<View>("landing");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [linkToken, setLinkToken] = useState<string | null>(null); // multi-file / folder link
  const [verifyToken, setVerifyToken] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fileParam = params.get("file");
    const linkParam = params.get("c");
    const verifyParam = params.get("verify");

    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setUser(d.user ?? null);
        setShareToken(fileParam);
        setLinkToken(linkParam);
        setVerifyToken(verifyParam);
      })
      .catch(() => {
        setUser(null);
        setShareToken(fileParam);
        setLinkToken(linkParam);
        setVerifyToken(verifyParam);
      })
      .finally(() => setBooting(false));
  }, []);

  const openAuth = useCallback((mode: AuthMode) => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  const onAuthed = (u: SessionUser) => {
    setUser(u);
    setView("dashboard");
  };

  const onLogout = () => {
    setUser(null);
    setView("landing");
  };

  if (booting) return <BootScreen />;

  // Email verification link view
  if (verifyToken) {
    return (
      <EmailVerifyView
        token={verifyToken}
        onDone={() => {
          setVerifyToken(null);
          window.history.replaceState({}, "", "/");
          openAuth("login");
        }}
      />
    );
  }

  // Public share-link view (works without login)
  if (shareToken) return <SharedFileView token={shareToken} />;
  if (linkToken) return <SharedCollectionView token={linkToken} />;

  // Signed-in app views
  if (user && view === "dashboard") {
    return (
      <Dashboard
        user={user}
        onHome={() => setView("landing")}
        onAdmin={() => setView("admin")}
        onUpgrade={() => {
          setView("landing");
          requestAnimationFrame(() =>
            document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" })
          );
        }}
        onLogout={onLogout}
      />
    );
  }

  if (user && view === "admin" && user.role === "ADMIN") {
    return <AdminPanel user={user} onHome={() => setView("landing")} onLogout={onLogout} />;
  }

  return (
    <>
      <Landing
        user={user}
        onGetStarted={() => (user ? setView("dashboard") : openAuth("register"))}
        onLogin={() => openAuth("login")}
        onDashboard={() => setView("dashboard")}
        onAdmin={() => setView("admin")}
      />
      <AuthDialog
        open={authOpen}
        mode={authMode}
        onOpenChange={setAuthOpen}
        onModeChange={setAuthMode}
        onAuthed={onAuthed}
      />
    </>
  );
}
