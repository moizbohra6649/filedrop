import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { getSettings, publicSettings, saveSettings, DEFAULT_SETTINGS, type SettingsMap } from "@/lib/settings";

/** GET /api/admin/settings — full settings (admin only, includes secrets) */
export async function GET(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const settings = await getSettings();
  return NextResponse.json({ settings });
}

/** PATCH /api/admin/settings — manual site configuration */
export async function PATCH(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const patch: Partial<Record<keyof SettingsMap, string>> = {};

  for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof SettingsMap>) {
    const raw = body?.[key];
    if (raw === undefined || raw === null) continue;
    let value = String(raw);
    // booleans stored as "true"/"false"
    if (key === "allowRegistration" || key === "requireEmailVerification") {
      value = raw === true || value === "true" ? "true" : "false";
    }
    // numeric checks
    if (key === "maxFileSizeMB" || key === "smtpPort") {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) continue;
      value = String(Math.floor(n));
    }
    if (key === "paymentMode") value = value === "razorpay" ? "razorpay" : "manual";
    patch[key] = value;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  await saveSettings(patch);
  const settings = await getSettings();
  return NextResponse.json({ settings: publicSettings(settings), ok: true });
}
