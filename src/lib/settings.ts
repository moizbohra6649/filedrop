import { db } from "@/lib/db";

export const DEFAULT_SETTINGS = {
  siteName: "FileDrop",
  tagline: "Unlimited file sharing — unlimited files, unlimited storage, unlimited time.",
  supportEmail: "admin@filedrop.in",
  announcement: "", // empty = banner hidden
  allowRegistration: "true",
  requireEmailVerification: "false",
  maxFileSizeMB: "0", // 0 = unlimited
  paymentMode: "manual", // manual | razorpay
  razorpayKeyId: "",
  razorpaySecret: "",
  paymentInstructions:
    "Pay via UPI to filedrop@upi (or any method the admin shares), then submit your transaction reference below. The administrator will approve your upgrade shortly.",
  smtpHost: "",
  smtpPort: "587",
  smtpUser: "",
  smtpPass: "",
  smtpFrom: "",
};

export type SettingsMap = typeof DEFAULT_SETTINGS;

const CACHE_TTL_MS = 10_000;
let cache: { data: SettingsMap; at: number } | null = null;

/** Site-wide settings (DB-backed, cached ~10s, falls back to defaults). */
export async function getSettings(): Promise<SettingsMap> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.data;
  const result: SettingsMap = { ...DEFAULT_SETTINGS };
  try {
    const rows = await db.setting.findMany();
    for (const row of rows) {
      if (row.key in result && row.value !== null) {
        (result as Record<string, string>)[row.key] = row.value;
      }
    }
  } catch (err) {
    console.error("settings load error", err);
  }
  cache = { data: result, at: Date.now() };
  return result;
}

/** Persist a subset of settings and bust the cache. */
export async function saveSettings(patch: Partial<Record<keyof SettingsMap, string>>) {
  const entries = Object.entries(patch).filter(([k, v]) => k in DEFAULT_SETTINGS && typeof v === "string");
  for (const [key, value] of entries) {
    await db.setting.upsert({
      where: { key },
      create: { key, value: value as string },
      update: { value: value as string },
    });
  }
  cache = null;
}

/** Keys that are safe to expose to any visitor (no secrets). */
export function publicSettings(s: SettingsMap) {
  return {
    siteName: s.siteName,
    tagline: s.tagline,
    supportEmail: s.supportEmail,
    announcement: s.announcement,
    allowRegistration: s.allowRegistration === "true",
    requireEmailVerification: s.requireEmailVerification === "true",
    maxFileSizeMB: Number(s.maxFileSizeMB) || 0,
    paymentMode: s.paymentMode === "razorpay" && s.razorpayKeyId ? "razorpay" : "manual",
    razorpayKeyId: s.paymentMode === "razorpay" ? s.razorpayKeyId : "",
    paymentInstructions: s.paymentInstructions,
  };
}

export type PublicSettings = ReturnType<typeof publicSettings>;
