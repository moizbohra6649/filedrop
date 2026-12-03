import type { NextRequest } from "next/server";

/** The protocol the visitor used — behind Nginx the app itself only sees plain http. */
function forwardedProto(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-proto")?.split(",")[0].trim().toLowerCase();
  return fwd || req.nextUrl.protocol.replace(":", "");
}

/** True when the visitor is on HTTPS (cookies are then marked Secure). */
export function isHttps(req: NextRequest): boolean {
  return forwardedProto(req) === "https";
}

/**
 * The site's public address for links in emails, e.g. "https://files.example.com".
 * APP_URL (.env) wins; otherwise it is taken from the proxy headers / request.
 */
export function publicOrigin(req: NextRequest): string {
  const fromEnv = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim() || req.headers.get("host");
  return host ? `${forwardedProto(req)}://${host}` : req.nextUrl.origin;
}
