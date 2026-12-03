import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { isHttps } from "@/lib/request";

// Secrets that were published (old .env.example / old code fallback). Anyone could sign tokens with
// them, so they are treated as "not set".
const PUBLIC_SECRETS = new Set(["a3cef44e41d83c97b738582c94c5a0970e08e98f0af4cdd4", "filedrop-dev-secret-change-me"]);

/** Folder of the SQLite database (the secret file is kept next to it, outside the build). */
function dataDir(): string {
  const url = process.env.DATABASE_URL || "";
  if (url.startsWith("file:")) {
    const file = url.slice("file:".length).split("?")[0];
    return path.dirname(path.isAbsolute(file) ? file : path.resolve(process.cwd(), "prisma", file));
  }
  return path.join(process.cwd(), "db");
}

/** JWT_SECRET from the environment, or a random one generated once and saved in db/.jwt-secret. */
function loadSecret(): string {
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv && !PUBLIC_SECRETS.has(fromEnv)) return fromEnv;

  const file = path.join(dataDir(), ".jwt-secret");
  const read = () => {
    try {
      const s = fs.readFileSync(file, "utf8").trim();
      return s.length >= 32 ? s : null;
    } catch {
      return null;
    }
  };
  const existing = read();
  if (existing) return existing;
  const fresh = randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, fresh, { flag: "wx", mode: 0o600 }); // "wx": another worker may have just made it
    return fresh;
  } catch {
    return read() ?? fresh; // could not save: sessions then last until the next restart
  }
}

const SECRET = loadSecret();
export const COOKIE_NAME = "fd_token";
const MAX_AGE = 60 * 60 * 24 * 365; // 1 year — sessions last "unlimited" time

export type TokenPayload = {
  id: string;
  email: string;
  role: string;
};

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, SECRET, { expiresIn: MAX_AGE });
}

/** Short-lived token for scoped actions (e.g. password-protected download unlock). */
export function signShortToken(payload: Record<string, unknown>, ttlSeconds: number): string {
  return jwt.sign(payload, SECRET, { expiresIn: ttlSeconds });
}

export function verifyShortToken<T = Record<string, unknown>>(token: string): T | null {
  try {
    const decoded = jwt.verify(token, SECRET);
    if (typeof decoded === "object" && decoded !== null) return decoded as T;
    return null;
  } catch {
    return null;
  }
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, SECRET);
    if (typeof decoded === "object" && decoded !== null && "id" in decoded) {
      return decoded as unknown as TokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

/** Session cookie; Secure (HTTPS-only) whenever the visitor is on HTTPS. */
export function authCookie(value: string, req: NextRequest) {
  return {
    name: COOKIE_NAME,
    value,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps(req),
    path: "/",
    maxAge: MAX_AGE,
  };
}

export function clearCookie(req: NextRequest) {
  return { ...authCookie("", req), maxAge: 0 };
}

/** Returns the authenticated user based on the session cookie, or null. */
export async function getAuthUser(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  const user = await db.user.findUnique({ where: { id: payload.id } });
  return user ?? null;
}

export function isAuthed(user: Awaited<ReturnType<typeof getAuthUser>>): boolean {
  return user !== null && user !== undefined;
}

export function isAdmin(user: Awaited<ReturnType<typeof getAuthUser>>): boolean {
  return !!user && user.role === "ADMIN";
}

export function publicUser(user: {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: Date;
  emailVerified?: boolean;
  planId?: string | null;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    emailVerified: user.emailVerified !== false,
    planId: user.planId ?? null,
  };
}
