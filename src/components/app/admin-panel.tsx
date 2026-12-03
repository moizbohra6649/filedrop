"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Send,
  ArrowLeft,
  Users,
  Files,
  HardDrive,
  Download,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  Shield,
  ShieldOff,
  Plus,
  Pencil,
  TrendingUp,
  CreditCard,
  Settings as SettingsIcon,
  MailCheck,
  Wallet,
  Clock,
  CheckCircle2,
  XCircle,
  Copy,
  MailWarning,
  Loader2,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip as ReTooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { KindIcon } from "./file-icon";
import { currencySymbol, formatBytes, formatDate, type AdminFileItem, type AdminUserItem, type OrderItem, type PlanItem, type SessionUser } from "./types";

type OverviewData = {
  stats: {
    users: number;
    admins: number;
    files: number;
    storage: number;
    downloads: number;
    pendingPayments: number;
    paidPayments: number;
    unverifiedUsers: number;
  };
  chart: Array<{ day: string; uploads: number }>;
  recentUsers: Array<{ id: string; name: string; email: string; role: string; createdAt: string }>;
  recentFiles: Array<{ id: string; name: string; size: number; downloads: number; createdAt: string; owner: string }>;
};

type FullSettings = {
  siteName: string;
  tagline: string;
  supportEmail: string;
  announcement: string;
  allowRegistration: string;
  requireEmailVerification: string;
  maxFileSizeMB: string;
  paymentMode: string;
  razorpayKeyId: string;
  razorpaySecret: string;
  paymentInstructions: string;
  smtpHost: string;
  smtpPort: string;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
};

const emptyPlanForm = {
  id: null as string | null,
  name: "",
  price: "0",
  currency: "INR",
  period: "month",
  badge: "",
  isActive: true,
  order: "0",
  features: "Unlimited file sending\nUnlimited storage\nUnlimited retention",
};

export default function AdminPanel({
  user,
  onHome,
  onLogout,
}: {
  user: SessionUser;
  onHome: () => void;
  onLogout: () => void;
}) {
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserItem[] | null>(null);
  const [allFiles, setAllFiles] = useState<AdminFileItem[] | null>(null);
  const [plans, setPlans] = useState<PlanItem[] | null>(null);
  const [orders, setOrders] = useState<OrderItem[] | null>(null);
  const [settingsForm, setSettingsForm] = useState<FullSettings | null>(null);
  const [busySettings, setBusySettings] = useState(false);

  const [userSearch, setUserSearch] = useState("");
  const [fileSearch, setFileSearch] = useState("");

  // deletion targets
  const [userDelete, setUserDelete] = useState<AdminUserItem | null>(null);
  const [fileDelete, setFileDelete] = useState<AdminFileItem | null>(null);
  const [planDelete, setPlanDelete] = useState<PlanItem | null>(null);

  // plan editor
  const [planForm, setPlanForm] = useState<typeof emptyPlanForm | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const guard = (res: Response) => {
      if (res.status === 403) {
        const err = new Error("forbidden") as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      return res.json();
    };

    Promise.all([
      fetch("/api/admin/stats", { signal: controller.signal }).then(guard),
      fetch("/api/admin/users", { signal: controller.signal }).then(guard),
      fetch("/api/admin/files", { signal: controller.signal }).then(guard),
      fetch("/api/admin/plans", { signal: controller.signal }).then(guard),
      fetch("/api/admin/payments", { signal: controller.signal }).then(guard),
      fetch("/api/admin/settings", { signal: controller.signal }).then(guard),
    ])
      .then(([ov, us, fs, ps, pay, st]) => {
        setOverview({ ...ov });
        setUsers(us.users ?? []);
        setAllFiles(fs.files ?? []);
        setPlans(ps.plans ?? []);
        setOrders(pay.orders ?? []);
        setSettingsForm(st.settings ?? null);
      })
      .catch((err: Error & { status?: number }) => {
        if (err.name === "AbortError") return;
        if (err.status === 403) {
          onLogout();
          return;
        }
        toast.error("Could not load admin data.");
        setUsers([]);
        setAllFiles([]);
        setPlans([]);
        setOrders([]);
        setOverview(null);
      });
    return () => controller.abort();
  }, [refreshKey, onLogout]);

  /* ---------- actions ---------- */

  const toggleRole = async (u: AdminUserItem) => {
    const next = u.role === "ADMIN" ? "USER" : "ADMIN";
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: next }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Could not update role.");
      return;
    }
    toast.success(`${u.name} is now ${next === "ADMIN" ? "an admin" : "a regular user"}.`);
    reload();
  };

  /* Manual controls — verification & plan assignment */
  const toggleVerified = async (u: AdminUserItem) => {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailVerified: !u.emailVerified }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Could not update verification.");
      return;
    }
    toast.success(u.emailVerified ? `${u.name} marked as unverified.` : `${u.name} verified manually.`);
    reload();
  };

  const setUserPlan = async (u: AdminUserItem, planId: string) => {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: planId || null }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Could not change plan.");
      return;
    }
    toast.success(`${u.name} assigned to ${planId ? "a new plan" : "Free tier"}.`);
    reload();
  };

  const copyVerifyLink = async (u: AdminUserItem) => {
    if (!u.verifyToken) {
      toast.error("No pending verification token for this user.");
      return;
    }
    const url = `${window.location.origin}/?verify=${u.verifyToken}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Verification link copied — send it to ${u.email}`);
    } catch {
      const el = document.createElement("textarea");
      el.value = url;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      toast.success(`Verification link copied — send it to ${u.email}`);
    }
  };

  /* Payments */
  const setPaymentStatus = async (o: OrderItem, status: "PAID" | "REJECTED") => {
    const res = await fetch(`/api/admin/payments/${o.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Could not update payment.");
      return;
    }
    toast.success(
      status === "PAID"
        ? `Payment approved — ${o.user?.name ?? "user"} upgraded to ${o.planName}.`
        : "Payment rejected."
    );
    reload();
  };

  const deleteOrder = async (o: OrderItem) => {
    const res = await fetch(`/api/admin/payments/${o.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Could not delete order.");
      return;
    }
    toast.success("Order deleted.");
    reload();
  };

  /* Settings */
  const saveSettings = async () => {
    if (!settingsForm) return;
    setBusySettings(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsForm),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Save failed.");
        return;
      }
      toast.success("Settings saved — changes are live immediately.");
      reload();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusySettings(false);
    }
  };

  const deleteUser = async () => {
    if (!userDelete) return;
    const target = userDelete;
    setUserDelete(null);
    const res = await fetch(`/api/admin/users/${target.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Delete failed.");
      return;
    }
    toast.success(`Deleted ${target.name} and all their files.`);
    reload();
  };

  const deleteFile = async () => {
    if (!fileDelete) return;
    const target = fileDelete;
    setFileDelete(null);
    const res = await fetch(`/api/admin/files/${target.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Delete failed.");
      return;
    }
    toast.success("File deleted.");
    reload();
  };

  const deletePlan = async () => {
    if (!planDelete) return;
    const target = planDelete;
    setPlanDelete(null);
    const res = await fetch(`/api/admin/plans/${target.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Delete failed.");
      return;
    }
    toast.success(`Plan "${target.name}" deleted.`);
    reload();
  };

  const savePlan = async () => {
    if (!planForm) return;
    if (!planForm.name.trim()) {
      toast.error("Plan name is required.");
      return;
    }
    const payload = {
      name: planForm.name,
      price: Number(planForm.price) || 0,
      currency: planForm.currency,
      period: planForm.period,
      badge: planForm.badge.trim() || null,
      isActive: planForm.isActive,
      order: Number(planForm.order) || 0,
      features: planForm.features.split("\n").map((s) => s.trim()).filter(Boolean),
    };
    const res = planForm.id
      ? await fetch(`/api/admin/plans/${planForm.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
      : await fetch("/api/admin/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Save failed.");
      return;
    }
    toast.success(planForm.id ? "Plan updated." : "Plan created.");
    setPlanForm(null);
    reload();
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    onLogout();
  };

  const filteredUsers = (users ?? []).filter(
    (u) =>
      u.name.toLowerCase().includes(userSearch.trim().toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.trim().toLowerCase())
  );
  const filteredFiles = (allFiles ?? []).filter((f) => f.name.toLowerCase().includes(fileSearch.trim().toLowerCase()));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <button className="flex items-center gap-2.5" onClick={onHome} aria-label="Back to home">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Send className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight">
              Admin<span className="text-emerald-600">Panel</span>
            </span>
          </button>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
              {user.email}
            </Badge>
            <Button variant="outline" size="sm" onClick={onHome}>
              <ArrowLeft className="h-4 w-4" /> Home
            </Button>
            <Button variant="outline" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" /> Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Tabs defaultValue="overview">
          <div className="w-full overflow-x-auto pb-1">
            <TabsList className="inline-flex min-w-full lg:min-w-0">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="users">Users</TabsTrigger>
              <TabsTrigger value="files">Files</TabsTrigger>
              <TabsTrigger value="payments">
                Payments
                {overview && overview.stats.pendingPayments > 0 && (
                  <Badge className="ml-1.5 bg-amber-500 px-1.5 py-0 text-[10px] text-white">
                    {overview.stats.pendingPayments}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="plans">Plans</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>
          </div>

          {/* ---------------- Overview ---------------- */}
          <TabsContent value="overview" className="mt-6 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {overview === null ? (
                [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)
              ) : (
                <>
                  {[
                    { icon: Users, label: "Registered users", value: String(overview.stats.users), alert: false },
                    { icon: Files, label: "Files uploaded", value: String(overview.stats.files), alert: false },
                    { icon: HardDrive, label: "Storage used", value: formatBytes(overview.stats.storage), alert: false },
                    { icon: Download, label: "Total downloads", value: String(overview.stats.downloads), alert: false },
                    {
                      icon: Wallet,
                      label: "Pending payments",
                      value: String(overview.stats.pendingPayments),
                      alert: overview.stats.pendingPayments > 0,
                    },
                    {
                      icon: MailWarning,
                      label: "Unverified users",
                      value: String(overview.stats.unverifiedUsers),
                      alert: overview.stats.unverifiedUsers > 0,
                    },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className={cn(
                        "flex items-center gap-4 rounded-2xl border bg-white p-5 shadow-sm",
                        s.alert && "border-amber-300 bg-amber-50"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-11 w-11 items-center justify-center rounded-xl",
                          s.alert ? "bg-amber-100 text-amber-600" : "bg-emerald-50 text-emerald-600"
                        )}
                      >
                        <s.icon className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="text-xl font-bold">{s.value}</div>
                        <div className="text-xs text-muted-foreground">{s.label}</div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>

            <div className="rounded-2xl border bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-semibold">
                  <TrendingUp className="h-4 w-4 text-emerald-600" /> Uploads — last 7 days
                </h3>
                <Button variant="outline" size="icon" onClick={reload} aria-label="Refresh overview">
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
              <div className="h-64">
                {overview === null ? (
                  <Skeleton className="h-full w-full" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.chart} margin={{ top: 5, right: 10, left: -18, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="day" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                      <ReTooltip
                        cursor={{ fill: "rgba(16,185,129,0.08)" }}
                        contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 13 }}
                      />
                      <Bar dataKey="uploads" name="Files uploaded" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border bg-white p-5 shadow-sm">
                <h3 className="font-semibold">Newest users</h3>
                <ul className="mt-3 max-h-56 space-y-3 overflow-y-auto">
                  {overview?.recentUsers.map((u) => (
                    <li key={u.id} className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">
                        {u.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{u.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                      </div>
                      {u.role === "ADMIN" && <Badge className="bg-slate-900 text-white">Admin</Badge>}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border bg-white p-5 shadow-sm">
                <h3 className="font-semibold">Latest uploads</h3>
                <ul className="mt-3 max-h-56 space-y-3 overflow-y-auto">
                  {overview?.recentFiles.map((f) => (
                    <li key={f.id} className="flex items-center gap-3">
                      <span className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{f.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatBytes(f.size)} · by {f.owner} · {formatDate(f.createdAt)}
                        </p>
                      </span>
                      <Badge variant="outline" className="shrink-0">
                        {f.downloads} ↓
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </TabsContent>

          {/* ---------------- Users ---------------- */}
          <TabsContent value="users" className="mt-6">
            <div className="rounded-2xl border bg-white shadow-sm">
              <div className="flex items-center justify-between p-4">
                <h3 className="font-semibold">All users</h3>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="w-64 pl-9"
                    placeholder="Search name or email…"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    aria-label="Search users"
                  />
                </div>
              </div>
              <div className="max-h-[520px] overflow-auto border-t">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Verified</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead className="text-right">Files</TableHead>
                      <TableHead className="text-right">Storage</TableHead>
                      <TableHead className="text-right">Downloads</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users === null ? (
                      [0, 1, 2].map((i) => (
                        <TableRow key={i}>
                          <TableCell colSpan={9}><Skeleton className="h-6 w-full" /></TableCell>
                        </TableRow>
                      ))
                    ) : filteredUsers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="h-32 text-center text-muted-foreground">
                          No users found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredUsers.map((u) => (
                        <TableRow key={u.id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">
                                {u.name.slice(0, 1).toUpperCase()}
                              </span>
                              <div>
                                <p className="text-sm font-medium">{u.name}</p>
                                <p className="text-xs text-muted-foreground">{u.email}</p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge className={u.role === "ADMIN" ? "bg-slate-900 text-white" : "bg-emerald-600 text-white"}>
                              {u.role}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {u.emailVerified ? (
                              <Badge variant="outline" className="gap-1 border-emerald-200 bg-emerald-50 text-emerald-700">
                                <MailCheck className="h-3 w-3" /> Yes
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="gap-1 border-amber-300 bg-amber-50 text-amber-700">
                                <Clock className="h-3 w-3" /> Pending
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            <select
                              className="h-8 rounded-md border border-input bg-transparent px-2 text-xs shadow-sm"
                              value={u.planId ?? ""}
                              onChange={(e) => setUserPlan(u, e.target.value)}
                              aria-label={`Assign plan to ${u.name}`}
                            >
                              <option value="">Free</option>
                              {(plans ?? []).map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </TableCell>
                          <TableCell className="text-right text-sm">{u.fileCount}</TableCell>
                          <TableCell className="text-right text-sm">{formatBytes(u.storage)}</TableCell>
                          <TableCell className="text-right text-sm">{u.downloads}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatDate(u.createdAt)}</TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1.5">
                              {!u.emailVerified && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Verify manually"
                                    onClick={() => toggleVerified(u)}
                                    aria-label={`Verify ${u.name} manually`}
                                  >
                                    <MailCheck className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Copy verification link to send manually"
                                    onClick={() => copyVerifyLink(u)}
                                    aria-label={`Copy verification link for ${u.name}`}
                                  >
                                    <Copy className="h-4 w-4" />
                                  </Button>
                                </>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={u.id === user.id}
                                title={u.role === "ADMIN" ? "Demote to user" : "Promote to admin"}
                                onClick={() => toggleRole(u)}
                                aria-label={`Toggle admin role for ${u.name}`}
                              >
                                {u.role === "ADMIN" ? <ShieldOff className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-red-500 hover:bg-red-50 hover:text-red-600"
                                disabled={u.id === user.id}
                                title="Delete user"
                                onClick={() => setUserDelete(u)}
                                aria-label={`Delete ${u.name}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </TabsContent>

          {/* ---------------- Files ---------------- */}
          <TabsContent value="files" className="mt-6">
            <div className="rounded-2xl border bg-white shadow-sm">
              <div className="flex items-center justify-between p-4">
                <h3 className="font-semibold">All files on platform</h3>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="w-64 pl-9"
                    placeholder="Search files…"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    aria-label="Search all files"
                  />
                </div>
              </div>
              <div className="max-h-[520px] overflow-auto border-t">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>File</TableHead>
                      <TableHead>Owner</TableHead>
                      <TableHead className="text-right">Size</TableHead>
                      <TableHead className="text-right">Downloads</TableHead>
                      <TableHead>Shared</TableHead>
                      <TableHead>Uploaded</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allFiles === null ? (
                      [0, 1, 2].map((i) => (
                        <TableRow key={i}>
                          <TableCell colSpan={7}><Skeleton className="h-6 w-full" /></TableCell>
                        </TableRow>
                      ))
                    ) : filteredFiles.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                          No files found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredFiles.map((f) => (
                        <TableRow key={f.id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <KindIcon mime={f.mimeType} name={f.name} iconClass="h-4 w-4" />
                              <span className="max-w-56 truncate text-sm font-medium" title={f.name}>
                                {f.name}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">
                            <p className="font-medium">{f.owner?.name ?? "—"}</p>
                            <p className="text-xs text-muted-foreground">{f.owner?.email}</p>
                          </TableCell>
                          <TableCell className="text-right text-sm">{formatBytes(f.size)}</TableCell>
                          <TableCell className="text-right text-sm">{f.downloads}</TableCell>
                          <TableCell>
                            <Badge variant={f.isPublic ? "default" : "outline"} className={f.isPublic ? "bg-emerald-600 text-white" : ""}>
                              {f.isPublic ? "Public" : "Off"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatDate(f.createdAt)}</TableCell>
                          <TableCell>
                            <div className="flex justify-end">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-red-500 hover:bg-red-50 hover:text-red-600"
                                onClick={() => setFileDelete(f)}
                                aria-label={`Delete ${f.name}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </TabsContent>

          {/* ---------------- Payments ---------------- */}
          <TabsContent value="payments" className="mt-6">
            <div className="rounded-2xl border bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div>
                  <h3 className="font-semibold">Payment orders</h3>
                  <p className="text-sm text-muted-foreground">
                    Approve manual payments to activate the user&rsquo;s plan instantly.
                  </p>
                </div>
                <Button variant="outline" size="icon" onClick={reload} aria-label="Refresh payments">
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
              <div className="max-h-[520px] overflow-auto border-t">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orders === null ? (
                      [0, 1, 2].map((i) => (
                        <TableRow key={i}>
                          <TableCell colSpan={8}><Skeleton className="h-6 w-full" /></TableCell>
                        </TableRow>
                      ))
                    ) : orders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                          No payment orders yet. Upgrades requested by users appear here.
                        </TableCell>
                      </TableRow>
                    ) : (
                      orders.map((o) => (
                        <TableRow key={o.id}>
                          <TableCell>
                            <p className="text-sm font-medium">{o.user?.name ?? "—"}</p>
                            <p className="text-xs text-muted-foreground">{o.user?.email}</p>
                          </TableCell>
                          <TableCell className="text-sm font-medium">{o.planName}</TableCell>
                          <TableCell className="text-right text-sm font-semibold">
                            {currencySymbol(o.currency)}{o.amount}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{o.method === "RAZORPAY" ? "Razorpay" : "Manual"}</Badge>
                          </TableCell>
                          <TableCell className="max-w-40">
                            <span className="block truncate text-xs text-muted-foreground" title={o.txnRef ?? ""}>
                              {o.txnRef || o.razorpayPaymentId || "—"}
                            </span>
                          </TableCell>
                          <TableCell>
                            {o.status === "PAID" ? (
                              <Badge variant="outline" className="gap-1 border-emerald-200 bg-emerald-50 text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" /> Paid
                              </Badge>
                            ) : o.status === "REJECTED" ? (
                              <Badge variant="outline" className="gap-1 border-red-200 bg-red-50 text-red-700">
                                <XCircle className="h-3 w-3" /> Rejected
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="gap-1 border-amber-300 bg-amber-50 text-amber-700">
                                <Clock className="h-3 w-3" /> Pending
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatDate(o.createdAt)}</TableCell>
                          <TableCell>
                            {o.status === "PENDING" ? (
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  className="h-8 bg-emerald-600 text-white hover:bg-emerald-500"
                                  onClick={() => setPaymentStatus(o, "PAID")}
                                  aria-label={`Approve payment for ${o.user?.name}`}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                                  onClick={() => setPaymentStatus(o, "REJECTED")}
                                  aria-label={`Reject payment for ${o.user?.name}`}
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            ) : (
                              <div className="flex justify-end">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-red-500 hover:bg-red-50 hover:text-red-600"
                                  onClick={() => deleteOrder(o)}
                                  aria-label={`Delete order from ${o.user?.name}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </TabsContent>

          {/* ---------------- Settings ---------------- */}
          <TabsContent value="settings" className="mt-6">
            {settingsForm === null ? (
              <Skeleton className="h-96 rounded-2xl" />
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">Manual site settings</h3>
                    <p className="text-sm text-muted-foreground">
                      Every change applies live across the site — no restart needed.
                    </p>
                  </div>
                  <Button
                    className="bg-emerald-600 text-white hover:bg-emerald-500"
                    onClick={saveSettings}
                    disabled={busySettings}
                  >
                    {busySettings ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Save all settings
                  </Button>
                </div>

                {/* Site identity */}
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                  <h4 className="flex items-center gap-2 font-semibold">
                    <SettingsIcon className="h-4 w-4 text-emerald-600" /> Site identity
                  </h4>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="set-siteName">Site name</Label>
                      <Input
                        id="set-siteName"
                        value={settingsForm.siteName}
                        onChange={(e) => setSettingsForm({ ...settingsForm, siteName: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="set-supportEmail">Support email</Label>
                      <Input
                        id="set-supportEmail"
                        type="email"
                        value={settingsForm.supportEmail}
                        onChange={(e) => setSettingsForm({ ...settingsForm, supportEmail: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="set-tagline">Tagline (hero + footer)</Label>
                      <Input
                        id="set-tagline"
                        value={settingsForm.tagline}
                        onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="set-announcement">Announcement banner (empty = hidden)</Label>
                      <Input
                        id="set-announcement"
                        placeholder="e.g. Launch offer: Pro plan free for students this month!"
                        value={settingsForm.announcement}
                        onChange={(e) => setSettingsForm({ ...settingsForm, announcement: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                {/* Registration & uploads */}
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                  <h4 className="flex items-center gap-2 font-semibold">
                    <Users className="h-4 w-4 text-emerald-600" /> Registration & uploads
                  </h4>
                  <div className="mt-4 grid gap-5 sm:grid-cols-2">
                    <div className="flex items-center gap-3">
                      <Switch
                        id="set-allowReg"
                        checked={settingsForm.allowRegistration === "true"}
                        onCheckedChange={(v) => setSettingsForm({ ...settingsForm, allowRegistration: v ? "true" : "false" })}
                      />
                      <div>
                        <Label htmlFor="set-allowReg">Allow new registrations</Label>
                        <p className="text-xs text-muted-foreground">Off = login-only mode</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Switch
                        id="set-requireVerify"
                        checked={settingsForm.requireEmailVerification === "true"}
                        onCheckedChange={(v) => setSettingsForm({ ...settingsForm, requireEmailVerification: v ? "true" : "false" })}
                      />
                      <div>
                        <Label htmlFor="set-requireVerify">Require email verification</Label>
                        <p className="text-xs text-muted-foreground">
                          Off = instant access. On = verify via email / manual link.
                        </p>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="set-maxSize">Max upload size per file (MB, 0 = unlimited)</Label>
                      <Input
                        id="set-maxSize"
                        type="number"
                        min={0}
                        value={settingsForm.maxFileSizeMB}
                        onChange={(e) => setSettingsForm({ ...settingsForm, maxFileSizeMB: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                {/* Payments */}
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                  <h4 className="flex items-center gap-2 font-semibold">
                    <CreditCard className="h-4 w-4 text-emerald-600" /> Payments
                  </h4>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="set-payMode">Payment mode</Label>
                      <select
                        id="set-payMode"
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                        value={settingsForm.paymentMode}
                        onChange={(e) => setSettingsForm({ ...settingsForm, paymentMode: e.target.value })}
                      >
                        <option value="manual">Manual (UPI / bank + admin approval)</option>
                        <option value="razorpay">Razorpay (auto gateway)</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="set-rzpKey">Razorpay Key ID</Label>
                      <Input
                        id="set-rzpKey"
                        placeholder="rzp_live_... / rzp_test_..."
                        value={settingsForm.razorpayKeyId}
                        onChange={(e) => setSettingsForm({ ...settingsForm, razorpayKeyId: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="set-rzpSecret">Razorpay Key Secret</Label>
                      <Input
                        id="set-rzpSecret"
                        type="password"
                        placeholder="••••••••••••"
                        value={settingsForm.razorpaySecret}
                        onChange={(e) => setSettingsForm({ ...settingsForm, razorpaySecret: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="set-payInstr">Manual payment instructions (shown to users)</Label>
                      <textarea
                        id="set-payInstr"
                        className="min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm"
                        value={settingsForm.paymentInstructions}
                        onChange={(e) => setSettingsForm({ ...settingsForm, paymentInstructions: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                {/* Email / SMTP */}
                <div className="rounded-2xl border bg-white p-5 shadow-sm">
                  <h4 className="flex items-center gap-2 font-semibold">
                    <MailCheck className="h-4 w-4 text-emerald-600" /> Email (SMTP) — optional
                  </h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Configure SMTP to send verification emails automatically. Without SMTP, verification links appear
                    in the Users tab for manual sharing.
                  </p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="set-smtpHost">SMTP host</Label>
                      <Input
                        id="set-smtpHost"
                        placeholder="smtp.gmail.com"
                        value={settingsForm.smtpHost}
                        onChange={(e) => setSettingsForm({ ...settingsForm, smtpHost: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="set-smtpPort">SMTP port</Label>
                      <Input
                        id="set-smtpPort"
                        type="number"
                        placeholder="587"
                        value={settingsForm.smtpPort}
                        onChange={(e) => setSettingsForm({ ...settingsForm, smtpPort: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="set-smtpUser">SMTP username</Label>
                      <Input
                        id="set-smtpUser"
                        value={settingsForm.smtpUser}
                        onChange={(e) => setSettingsForm({ ...settingsForm, smtpUser: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="set-smtpPass">SMTP password / app password</Label>
                      <Input
                        id="set-smtpPass"
                        type="password"
                        value={settingsForm.smtpPass}
                        onChange={(e) => setSettingsForm({ ...settingsForm, smtpPass: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="set-smtpFrom">From address (optional)</Label>
                      <Input
                        id="set-smtpFrom"
                        placeholder={settingsForm.smtpUser || "no-reply@yoursite.com"}
                        value={settingsForm.smtpFrom}
                        onChange={(e) => setSettingsForm({ ...settingsForm, smtpFrom: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    className="bg-emerald-600 text-white hover:bg-emerald-500"
                    onClick={saveSettings}
                    disabled={busySettings}
                  >
                    {busySettings ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Save all settings
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* ---------------- Plans ---------------- */}
          <TabsContent value="plans" className="mt-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-semibold">Pricing plans</h3>
                <p className="text-sm text-muted-foreground">These plans appear on the public pricing page.</p>
              </div>
              <Button
                className="bg-emerald-600 text-white hover:bg-emerald-500"
                onClick={() => setPlanForm({ ...emptyPlanForm })}
              >
                <Plus className="h-4 w-4" /> Add plan
              </Button>
            </div>

            {plans === null ? (
              <div className="grid gap-4 md:grid-cols-3">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}
              </div>
            ) : plans.length === 0 ? (
              <div className="rounded-2xl border border-dashed p-12 text-center text-muted-foreground">
                No plans yet. Click &ldquo;Add plan&rdquo; to create your first pricing plan.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {plans.map((p) => (
                  <div key={p.id} className={`flex flex-col rounded-2xl border bg-white p-5 shadow-sm ${!p.isActive ? "opacity-60" : ""}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="text-lg font-semibold">{p.name}</h4>
                        <p className="mt-1 text-2xl font-extrabold">
                          {p.price === 0 ? "Free" : `${currencySymbol(p.currency)}${p.price}`}
                          {p.price > 0 && <span className="text-sm font-normal text-muted-foreground"> / {p.period}</span>}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        {p.badge && <Badge className="bg-emerald-600 text-white">{p.badge}</Badge>}
                        <Badge variant={p.isActive ? "default" : "outline"} className={p.isActive ? "bg-slate-900 text-white" : ""}>
                          {p.isActive ? "Live" : "Hidden"}
                        </Badge>
                      </div>
                    </div>
                    <ul className="mt-4 flex-1 space-y-1.5">
                      {p.featureList.map((f, i) => (
                        <li key={i} className="text-xs text-muted-foreground">• {f}</li>
                      ))}
                    </ul>
                    <div className="mt-4 flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() =>
                          setPlanForm({
                            id: p.id,
                            name: p.name,
                            price: String(p.price),
                            currency: p.currency,
                            period: p.period,
                            badge: p.badge ?? "",
                            isActive: p.isActive,
                            order: String(p.order),
                            features: p.featureList.join("\n"),
                          })
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() => setPlanDelete(p)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </main>

      <footer className="mt-auto border-t bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs text-muted-foreground">
          © {new Date().getFullYear()} FileDrop Admin — manage users, files and pricing
        </div>
      </footer>

      {/* Delete user confirm */}
      <AlertDialog open={!!userDelete} onOpenChange={(v) => !v && setUserDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {userDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the account and all {userDelete?.fileCount ?? 0} of their files. This cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-500" onClick={deleteUser}>
              Delete user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete file confirm */}
      <AlertDialog open={!!fileDelete} onOpenChange={(v) => !v && setFileDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{fileDelete?.name}&rdquo; owned by {fileDelete?.owner?.name} will be permanently deleted.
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

      {/* Delete plan confirm */}
      <AlertDialog open={!!planDelete} onOpenChange={(v) => !v && setPlanDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete plan &ldquo;{planDelete?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              The plan will disappear from the public pricing page immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-500" onClick={deletePlan}>
              Delete plan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Plan editor */}
      <Dialog open={!!planForm} onOpenChange={(v) => !v && setPlanForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{planForm?.id ? "Edit plan" : "Add plan"}</DialogTitle>
            <DialogDescription>Configure how this plan appears on the public pricing page.</DialogDescription>
          </DialogHeader>
          {planForm && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="plan-name">Plan name</Label>
                  <Input
                    id="plan-name"
                    value={planForm.name}
                    onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                    placeholder="Pro"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="plan-badge">Badge (optional)</Label>
                  <Input
                    id="plan-badge"
                    value={planForm.badge}
                    onChange={(e) => setPlanForm({ ...planForm, badge: e.target.value })}
                    placeholder="Most Popular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="plan-price">Price</Label>
                  <Input
                    id="plan-price"
                    type="number"
                    min={0}
                    value={planForm.price}
                    onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="plan-currency">Currency</Label>
                  <select
                    id="plan-currency"
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                    value={planForm.currency}
                    onChange={(e) => setPlanForm({ ...planForm, currency: e.target.value })}
                  >
                    <option value="INR">INR ₹</option>
                    <option value="USD">USD $</option>
                    <option value="EUR">EUR €</option>
                    <option value="GBP">GBP £</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="plan-period">Period</Label>
                  <select
                    id="plan-period"
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                    value={planForm.period}
                    onChange={(e) => setPlanForm({ ...planForm, period: e.target.value })}
                  >
                    <option value="month">month</option>
                    <option value="year">year</option>
                    <option value="quarter">quarter</option>
                    <option value="one-time">one-time</option>
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="plan-features">Features (one per line)</Label>
                <textarea
                  id="plan-features"
                  className="min-h-32 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm"
                  value={planForm.features}
                  onChange={(e) => setPlanForm({ ...planForm, features: e.target.value })}
                />
              </div>
              <div className="flex items-center gap-6">
                <div className="flex items-center gap-2">
                  <Switch
                    id="plan-active"
                    checked={planForm.isActive}
                    onCheckedChange={(v) => setPlanForm({ ...planForm, isActive: v })}
                  />
                  <Label htmlFor="plan-active">Visible on pricing page</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="plan-order">Order</Label>
                  <Input
                    id="plan-order"
                    type="number"
                    className="w-20"
                    value={planForm.order}
                    onChange={(e) => setPlanForm({ ...planForm, order: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanForm(null)}>
              Cancel
            </Button>
            <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={savePlan}>
              {planForm?.id ? "Save changes" : "Create plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
