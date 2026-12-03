import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

const PLANS = [
  {
    name: "Free",
    price: 0,
    badge: null as string | null,
    order: 0,
    features: JSON.stringify([
      "Unlimited file sending",
      "Unlimited storage",
      "Files stored forever — never expire",
      "Instant shareable links",
      "Download counter & file management",
    ]),
  },
  {
    name: "Pro",
    price: 99,
    badge: "Most Popular",
    order: 1,
    features: JSON.stringify([
      "Everything in Free",
      "Unlimited files, storage & retention",
      "Upload up to 10 GB per file",
      "Priority processing & faster uploads",
      "Advanced dashboard analytics",
      "Email support",
    ]),
  },
  {
    name: "Unlimited Elite",
    price: 249,
    badge: null as string | null,
    order: 2,
    features: JSON.stringify([
      "Everything in Pro",
      "Truly unlimited — no caps ever",
      "Team workspaces & shared folders",
      "Central admin console access",
      "Detailed usage reports",
      "24×7 priority support",
    ]),
  },
];

let seedPromise: Promise<void> | null = null;

async function runSeed() {
  try {
    // First admin account — only when there is no admin at all.
    // On a server, ADMIN_EMAIL / ADMIN_PASSWORD come from .env (deploy/install.sh writes them). A public
    // server must never get the well-known demo password, so production without ADMIN_PASSWORD gets a
    // random one, printed once to the server log.
    const anyAdmin = await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } });
    if (!anyAdmin) {
      const adminEmail = (process.env.ADMIN_EMAIL || "admin@filedrop.in").trim().toLowerCase();
      let password = process.env.ADMIN_PASSWORD || "";
      if (!password) {
        password = process.env.NODE_ENV === "production" ? randomBytes(12).toString("base64url") : "Admin@12345";
        if (process.env.NODE_ENV === "production") {
          console.warn(`[FileDrop] Admin account created: ${adminEmail} / ${password} — log in and change this password.`);
        }
      }
      const taken = await db.user.findUnique({ where: { email: adminEmail }, select: { id: true } });
      if (taken) {
        console.error(`[FileDrop] No admin exists, but ${adminEmail} is a normal account — not promoting it. Set ADMIN_EMAIL to a new address.`);
      } else {
        await db.user.create({
          data: { name: "Admin", email: adminEmail, password: await bcrypt.hash(password, 10), role: "ADMIN" },
        });
      }
    }

    // Pricing plans
    const planCount = await db.plan.count();
    if (planCount === 0) {
      for (const p of PLANS) {
        await db.plan.create({ data: p });
      }
    }
  } catch (err) {
    // Do not crash requests if seeding races
    seedPromise = null;
    console.error("Seed error:", err);
  }
}

/** Idempotent seed — runs once per server process. */
export function ensureSeed(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed();
  }
  return seedPromise;
}
