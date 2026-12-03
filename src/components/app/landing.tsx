"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Send,
  Infinity as InfinityIcon,
  HardDrive,
  Hourglass,
  Link2,
  ShieldCheck,
  Zap,
  Check,
  ArrowRight,
  UserPlus,
  UploadCloud,
  MousePointerClick,
  LayoutDashboard,
  Shield,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import type { PlanItem, PublicSiteSettings, SessionUser } from "./types";
import { currencySymbol } from "./types";
import PurchaseDialog from "./purchase-dialog";
import { Megaphone } from "lucide-react";

const FEATURES = [
  {
    icon: InfinityIcon,
    title: "Unlimited files",
    desc: "Send as many files as you want — no daily caps, no monthly limits, no hidden throttles.",
  },
  {
    icon: HardDrive,
    title: "Unlimited storage",
    desc: "Every file you upload gets stored in full. We never ask you to delete something to make room.",
  },
  {
    icon: Hourglass,
    title: "Unlimited time",
    desc: "Your files never expire. Upload today, download after a year — the link keeps working.",
  },
  {
    icon: Link2,
    title: "Instant share links",
    desc: "One click to copy a clean share link. Anyone with the link can download — no account needed.",
  },
  {
    icon: ShieldCheck,
    title: "Private & secure",
    desc: "Hashed passwords, HTTP-only sessions and owner-only controls. Toggle sharing off anytime.",
  },
  {
    icon: Zap,
    title: "Fast & simple",
    desc: "Drag, drop, done. Real upload progress, live download counters and instant file management.",
  },
];

const STEPS = [
  {
    icon: UserPlus,
    title: "Create your free account",
    desc: "Register with just your name, email and a password. Takes under 30 seconds — no credit card needed.",
  },
  {
    icon: UploadCloud,
    title: "Upload anything, unlimited",
    desc: "Drag & drop or browse to pick files. Upload as many as you like, stored forever — they never expire.",
  },
  {
    icon: MousePointerClick,
    title: "Share the link anywhere",
    desc: "Copy your file's share link and send it on WhatsApp, email or chat. Recipients download instantly.",
  },
];

export default function Landing({
  user,
  onGetStarted,
  onLogin,
  onDashboard,
  onAdmin,
}: {
  user: SessionUser | null;
  onGetStarted: () => void;
  onLogin: () => void;
  onDashboard: () => void;
  onAdmin: () => void;
}) {
  const [plans, setPlans] = useState<PlanItem[] | null>(null);
  const [site, setSite] = useState<PublicSiteSettings | null>(null);
  const [purchasePlan, setPurchasePlan] = useState<PlanItem | null>(null);

  useEffect(() => {
    fetch("/api/plans")
      .then((r) => r.json())
      .then((d) => setPlans(d.plans ?? []))
      .catch(() => setPlans([]));
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setSite(d.settings ?? null))
      .catch(() => setSite(null));
  }, []);

  const siteName = site?.siteName || "FileDrop";

  const handlePlan = (plan: PlanItem) => {
    if (!user) {
      // not signed in — send to registration, remember intent via plan choice later
      onGetStarted();
      return;
    }
    if (plan.price > 0 && user.planId !== plan.id) {
      setPurchasePlan(plan);
    } else if (plan.price > 0 && user.planId === plan.id) {
      toast.info(`You are already on the ${plan.name} plan.`);
    } else {
      onGetStarted();
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* ---------- Announcement banner (admin setting) ---------- */}
      {site?.announcement ? (
        <div className="flex items-center justify-center gap-2 bg-emerald-600 px-4 py-2 text-center text-sm font-medium text-white">
          <Megaphone className="h-4 w-4 shrink-0" />
          <span>{site.announcement}</span>
        </div>
      ) : null}

      {/* ---------- Header ---------- */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-slate-950/90 backdrop-blur supports-[backdrop-filter]:bg-slate-950/70">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5" aria-label={`${siteName} home`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
              <Send className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight text-white">{siteName}</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-300 md:flex" aria-label="Main navigation">
            <a href="#features" className="transition-colors hover:text-white">Features</a>
            <a href="#how" className="transition-colors hover:text-white">How it works</a>
            <a href="#pricing" className="transition-colors hover:text-white">Pricing</a>
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                {user.role === "ADMIN" && (
                  <Button variant="ghost" size="sm" className="text-slate-200 hover:bg-white/10 hover:text-white" onClick={onAdmin}>
                    <Shield className="h-4 w-4" /> Admin
                  </Button>
                )}
                <Button size="sm" className="bg-emerald-500 text-white hover:bg-emerald-400" onClick={onDashboard}>
                  <LayoutDashboard className="h-4 w-4" /> Dashboard
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" className="text-slate-200 hover:bg-white/10 hover:text-white" onClick={onLogin}>
                  Login
                </Button>
                <Button size="sm" className="bg-emerald-500 text-white hover:bg-emerald-400" onClick={onGetStarted}>
                  Get Started Free
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ---------- Hero ---------- */}
      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -top-40 left-1/2 h-[500px] w-[800px] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[120px]" />
          <div className="absolute top-40 -left-20 h-72 w-72 rounded-full bg-teal-500/10 blur-[100px]" />
          <div className="absolute top-20 -right-20 h-72 w-72 rounded-full bg-emerald-400/10 blur-[100px]" />
        </div>

        <div className="relative mx-auto max-w-6xl px-4 py-20 md:py-28">
          <div className="mx-auto max-w-3xl text-center">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
              <Badge variant="outline" className="mb-6 gap-2 border-emerald-500/40 bg-emerald-500/10 px-4 py-1.5 text-emerald-300">
                <InfinityIcon className="h-4 w-4" /> Truly unlimited — files, storage & time
              </Badge>
              <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl md:text-6xl">
                Send files to anyone.
                <span className="mt-2 block bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent">
                  Unlimited. Forever. Free.
                </span>
              </h1>
              <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-slate-300">
                {site?.tagline ||
                  "FileDrop lets you register, log in and share unlimited files with unlimited storage for unlimited time. Drag & drop, get a link, done — no expiry dates, no size anxiety."}
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button size="lg" className="h-12 bg-emerald-500 px-8 text-base font-semibold text-white hover:bg-emerald-400" onClick={onGetStarted}>
                  {user ? "Open Dashboard" : "Start Sending — It's Free"} <ArrowRight className="h-5 w-5" />
                </Button>
                <a href="#pricing">
                  <Button size="lg" variant="outline" className="h-12 border-slate-700 bg-transparent px-8 text-base text-slate-200 hover:bg-white/10 hover:text-white">
                    View Pricing
                  </Button>
                </a>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="mx-auto mt-14 grid max-w-2xl grid-cols-3 divide-x divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900/60 shadow-2xl shadow-emerald-500/5"
            >
              {[
                { value: "∞", label: "Files you can send" },
                { value: "∞", label: "Storage included" },
                { value: "∞", label: "Retention time" },
              ].map((s) => (
                <div key={s.label} className="px-4 py-6">
                  <div className="text-3xl font-extrabold text-emerald-400">{s.value}</div>
                  <div className="mt-1 text-xs text-slate-400 sm:text-sm">{s.label}</div>
                </div>
              ))}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ---------- Features ---------- */}
      <section id="features" className="scroll-mt-20 bg-slate-50 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Everything you need, nothing that limits you</h2>
            <p className="mt-4 text-slate-600">
              Built for people who are tired of &ldquo;free plans&rdquo; that expire files after 7 days and hide everything behind paywalls.
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-all hover:-translate-y-1 hover:border-emerald-200 hover:shadow-lg hover:shadow-emerald-500/5"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition-colors group-hover:bg-emerald-500 group-hover:text-white">
                  <f.icon className="h-5.5 w-5.5" />
                </span>
                <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- How it works ---------- */}
      <section id="how" className="scroll-mt-20 bg-white py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">How FileDrop works</h2>
            <p className="mt-4 text-slate-600">Three steps. That&rsquo;s it.</p>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.title} className="relative rounded-2xl border border-slate-200 bg-slate-50 p-6">
                <span className="absolute -top-3 right-5 rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold text-white">
                  Step {i + 1}
                </span>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
                  <s.icon className="h-6 w-6" />
                </span>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Pricing ---------- */}
      <section id="pricing" className="scroll-mt-20 bg-slate-950 py-20 text-white">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Simple, honest pricing</h2>
            <p className="mt-4 text-slate-400">
              Every plan includes unlimited files, unlimited storage and unlimited retention. Paid plans add speed
              and team power — the free plan never expires.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {plans === null ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-96 rounded-2xl bg-slate-900" />)
            ) : plans.length === 0 ? (
              <p className="col-span-3 text-center text-slate-400">Plans will appear here soon.</p>
            ) : (
              plans.map((plan) => {
                const popular = plan.badge?.toLowerCase().includes("popular");
                return (
                  <div
                    key={plan.id}
                    className={`relative flex flex-col rounded-2xl border p-6 ${
                      popular
                        ? "border-emerald-500 bg-slate-900 shadow-xl shadow-emerald-500/10"
                        : "border-slate-800 bg-slate-900/50"
                    }`}
                  >
                    {plan.badge && (
                      <span
                        className={`absolute -top-3 left-1/2 -translate-x-1/2 rounded-full px-4 py-1 text-xs font-bold ${
                          popular ? "bg-emerald-500 text-white" : "bg-slate-700 text-slate-200"
                        }`}
                      >
                        {plan.badge}
                      </span>
                    )}
                    <h3 className="text-lg font-semibold">{plan.name}</h3>
                    <div className="mt-3 flex items-baseline gap-1">
                      <span className="text-4xl font-extrabold">
                        {plan.price === 0 ? "Free" : `${currencySymbol(plan.currency)}${plan.price}`}
                      </span>
                      {plan.price > 0 && <span className="text-sm text-slate-400">/ {plan.period}</span>}
                    </div>
                    <ul className="mt-6 flex-1 space-y-3">
                      {plan.featureList.map((f, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm text-slate-300">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> {f}
                        </li>
                      ))}
                    </ul>
                    <Button
                      className={`mt-6 h-11 ${
                        popular
                          ? "bg-emerald-500 text-white hover:bg-emerald-400"
                          : "border-slate-700 bg-white/5 text-white hover:bg-white/10"
                      }`}
                      variant={popular ? "default" : "outline"}
                      onClick={() => handlePlan(plan)}
                    >
                      {user && user.planId === plan.id
                        ? "Current plan ✓"
                        : plan.price === 0
                          ? user ? "Included" : "Get Started Free"
                          : user ? `Upgrade to ${plan.name}` : `Choose ${plan.name}`}
                    </Button>
                  </div>
                );
              })
            )}
          </div>

          <p className="mt-8 text-center text-xs text-slate-500">
            Prices shown in your admin&rsquo;s chosen currency. Payment is arranged by the site administrator after
            you create your free account.
          </p>
        </div>
      </section>

      {/* ---------- CTA + Footer ---------- */}
      <footer className="mt-auto border-t border-slate-800 bg-slate-950 text-slate-400">
        <div className="mx-auto max-w-6xl px-4 py-8">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-white">
                <Send className="h-4 w-4" />
              </span>
              <span className="font-bold text-white">
                File<span className="text-emerald-400">Drop</span>
              </span>
            </div>
            <p className="text-sm">{site?.tagline || "Unlimited file sharing — unlimited files, unlimited storage, unlimited time."}</p>
            <div className="flex items-center gap-4 text-sm">
              <a href="#features" className="hover:text-white">Features</a>
              <a href="#pricing" className="hover:text-white">Pricing</a>
              {site?.supportEmail && <a href={`mailto:${site.supportEmail}`} className="hover:text-white">Support</a>}
              <button className="hover:text-white" onClick={user ? onDashboard : onLogin}>
                {user ? "Dashboard" : "Login"}
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* ---------- Purchase dialog (payment gateway / manual approval) ---------- */}
      <PurchaseDialog
        open={!!purchasePlan}
        plan={purchasePlan}
        settings={
          site ?? {
            siteName: "FileDrop",
            tagline: "",
            supportEmail: "",
            announcement: "",
            allowRegistration: true,
            requireEmailVerification: false,
            maxFileSizeMB: 0,
            paymentMode: "manual",
            razorpayKeyId: "",
            paymentInstructions: "Contact the administrator to complete your payment.",
          }
        }
        onOpenChange={(v) => !v && setPurchasePlan(null)}
        onUpgraded={() => {
          // Called when the user closes the confirmation screen — refresh plan state in header/pricing
          window.location.reload();
        }}
      />
    </div>
  );
}
