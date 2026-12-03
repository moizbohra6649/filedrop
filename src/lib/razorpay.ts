import { createHmac, timingSafeEqual } from "crypto";
import { getSettings } from "@/lib/settings";

export type RazorpayOrder = {
  id: string;
  amount: number; // paise
  currency: string;
};

/**
 * Creates a Razorpay order server-side using keys from admin settings.
 * Throws when keys are missing or the API is unreachable — callers should
 * fall back to the manual payment flow.
 */
export async function createRazorpayOrder(
  amountRupees: number,
  currency: string,
  receipt: string
): Promise<RazorpayOrder> {
  const s = await getSettings();
  if (!s.razorpayKeyId || !s.razorpaySecret) throw new Error("Razorpay keys not configured");

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${s.razorpayKeyId}:${s.razorpaySecret}`).toString("base64")}`,
    },
    body: JSON.stringify({
      amount: Math.round(amountRupees * 100),
      currency: currency || "INR",
      receipt,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Razorpay order failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return (await res.json()) as RazorpayOrder;
}

/** Verifies the Razorpay checkout success signature (HMAC-SHA256). */
export async function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string
): Promise<boolean> {
  const s = await getSettings();
  if (!s.razorpaySecret) return false;
  const expected = createHmac("sha256", s.razorpaySecret).update(`${orderId}|${paymentId}`).digest("hex");
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}
