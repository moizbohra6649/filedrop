"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, CreditCard, Clock, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { currencySymbol, type PlanItem, type PublicSiteSettings } from "./types";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

type Stage = "intro" | "manual-form" | "done";

export default function PurchaseDialog({
  open,
  plan,
  settings,
  onOpenChange,
  onUpgraded,
}: {
  open: boolean;
  plan: PlanItem | null;
  settings: PublicSiteSettings;
  onOpenChange: (v: boolean) => void;
  onUpgraded: () => void;
}) {
  const [stage, setStage] = useState<Stage>("intro");
  const [txnRef, setTxnRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [activated, setActivated] = useState(false); // true = paid via Razorpay, plan is live now

  if (!plan) return null;

  const reset = () => {
    setStage("intro");
    setTxnRef("");
    setOrderId(null);
    setBusy(false);
    setActivated(false);
  };

  const close = (v: boolean) => {
    if (!v) {
      // Refresh the page state only once the user has seen the confirmation screen.
      if (stage === "done") onUpgraded();
      reset();
    }
    onOpenChange(v);
  };

  /* ---------- Razorpay flow ---------- */
  const payWithRazorpay = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not start payment.");
        return;
      }
      if (data.manual) {
        // Razorpay keys missing/unreachable — fall back to manual flow
        setOrderId(data.order.id);
        setStage("manual-form");
        return;
      }
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast.error("Could not load Razorpay checkout. Please use manual payment.");
        setOrderId(data.order.id);
        setStage("manual-form");
        return;
      }
      const rzp = new window.Razorpay!({
        key: data.razorpay.keyId,
        amount: data.razorpay.amount,
        currency: data.razorpay.currency,
        name: settings.siteName,
        description: `${plan.name} plan`,
        order_id: data.razorpay.orderId,
        prefill: { name: "", method: "upi" },
        theme: { color: "#10b981" },
        handler: async (response: Record<string, string>) => {
          const vres = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: data.order.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          });
          if (vres.ok) {
            toast.success(`${plan.name} plan activated!`);
            setActivated(true);
            setStage("done");
          } else {
            toast.error("Payment verification failed. Contact support.");
            close(false);
          }
        },
        modal: {
          ondismiss: () => {
            toast.info("Checkout closed. You can retry or pay manually.");
          },
        },
      });
      rzp.open();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  /* ---------- Manual flow ---------- */
  const startManual = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not create order.");
        return;
      }
      setOrderId(data.order.id);
      setStage("manual-form");
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const submitRef = async () => {
    if (!orderId || !txnRef.trim()) {
      toast.error("Please enter your transaction reference.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/payments/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, txnRef }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not submit reference.");
        return;
      }
      setStage("done");
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        {stage === "intro" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                Upgrade to {plan.name}
                {plan.badge && <Badge className="bg-emerald-600 text-white">{plan.badge}</Badge>}
              </DialogTitle>
              <DialogDescription>
                {plan.price === 0
                  ? "This plan is free."
                  : `${currencySymbol(plan.currency)}${plan.price} / ${plan.period} — unlimited files, storage & retention.`}
              </DialogDescription>
            </DialogHeader>
            {settings.paymentMode === "razorpay" && settings.razorpayKeyId ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Pay securely with UPI, cards or netbanking via Razorpay.
                </p>
                <Button className="w-full bg-emerald-600 text-white hover:bg-emerald-500" onClick={payWithRazorpay} disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                  Pay {currencySymbol(plan.currency)}{plan.price} via Razorpay
                </Button>
                <Button variant="outline" className="w-full" onClick={startManual} disabled={busy}>
                  Pay manually (UPI / bank transfer)
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {settings.paymentInstructions}
                </div>
                <Button className="w-full bg-emerald-600 text-white hover:bg-emerald-500" onClick={startManual} disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  I have paid — continue
                </Button>
              </div>
            )}
          </>
        )}

        {stage === "manual-form" && (
          <>
            <DialogHeader>
              <DialogTitle>Submit payment reference</DialogTitle>
              <DialogDescription>
                The administrator verifies payments manually and activates your plan.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="rounded-xl border bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                {settings.paymentInstructions}
              </div>
              <div className="space-y-2">
                <Label htmlFor="txn-ref">Transaction reference (UTR / UPI txn ID / note)</Label>
                <Input
                  id="txn-ref"
                  placeholder="e.g. UPI123456789"
                  value={txnRef}
                  onChange={(e) => setTxnRef(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={submitRef} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Submit reference
              </Button>
            </DialogFooter>
          </>
        )}

        {stage === "done" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" /> {activated ? "Payment successful" : "Order submitted"}
              </DialogTitle>
              <DialogDescription>
                {activated
                  ? `Your ${plan.name} plan is active now. Thank you!`
                  : `${plan.name} plan request received. Once the administrator approves your payment, your plan activates automatically.`}
              </DialogDescription>
            </DialogHeader>
            {activated ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> Status: paid — your receipt is in Billing in your dashboard.
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <Clock className="h-4 w-4 shrink-0" /> Status: awaiting admin approval — check Billing in your dashboard.
              </div>
            )}
            <DialogFooter>
              <Button className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={() => close(false)}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
