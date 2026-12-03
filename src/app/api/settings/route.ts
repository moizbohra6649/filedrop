import { NextResponse } from "next/server";
import { getSettings, publicSettings } from "@/lib/settings";
import { ensureSeed } from "@/lib/seed";

/** GET /api/settings — public site settings (no secrets) */
export async function GET() {
  await ensureSeed();
  const settings = await getSettings();
  return NextResponse.json({ settings: publicSettings(settings) });
}
