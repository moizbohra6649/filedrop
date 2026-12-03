import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { authCookie, publicUser, signToken } from "@/lib/auth";
import { ensureSeed } from "@/lib/seed";
import { getSettings } from "@/lib/settings";
import { sendMail } from "@/lib/mail";
import { publicOrigin } from "@/lib/request";

export async function POST(req: NextRequest) {
  await ensureSeed();
  try {
    const settings = await getSettings();

    if (settings.allowRegistration !== "true") {
      return NextResponse.json(
        { error: "New registrations are currently disabled by the administrator." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const name = (body?.name ?? "").toString().trim();
    const email = (body?.email ?? "").toString().trim().toLowerCase();
    const password = (body?.password ?? "").toString();

    if (!name || name.length > 80) {
      return NextResponse.json({ error: "Please enter your name." }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
    }

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "This email is already registered. Please log in." }, { status: 409 });
    }

    const requireVerification = settings.requireEmailVerification === "true";
    const verifyToken = requireVerification ? randomBytes(24).toString("hex") : null;

    const hash = await bcrypt.hash(password, 10);
    const user = await db.user.create({
      data: {
        name,
        email,
        password: hash,
        role: "USER",
        emailVerified: !requireVerification,
        verifyToken,
      },
    });

    if (requireVerification && verifyToken) {
      const origin = publicOrigin(req);
      const verifyUrl = `${origin}/?verify=${verifyToken}`;
      const sent = await sendMail(
        email,
        `Verify your ${settings.siteName} account`,
        `<p>Hi ${name},</p><p>Welcome to ${settings.siteName}! Verify your email by clicking the link below:</p>
         <p><a href="${verifyUrl}">${verifyUrl}</a></p>
         <p>This link does not expire, but it can be used only once.</p>`
      );
      return NextResponse.json(
        {
          user: publicUser(user),
          needsVerification: true,
          emailSent: sent,
          // If SMTP is not configured the admin verifies manually — surface the link to the admin panel.
        },
        { status: 201 }
      );
    }

    const token = signToken({ id: user.id, email: user.email, role: user.role });
    const res = NextResponse.json({ user: publicUser(user) }, { status: 201 });
    res.cookies.set(authCookie(token, req));
    return res;
  } catch (err) {
    console.error("register error", err);
    return NextResponse.json({ error: "Registration failed. Please try again." }, { status: 500 });
  }
}
