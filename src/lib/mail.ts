import nodemailer from "nodemailer";
import { getSettings } from "@/lib/settings";

/**
 * Sends an email using SMTP details stored in admin settings.
 * Returns true on success, false if SMTP is not configured or sending fails
 * (the verification link is always kept for manual admin delivery).
 */
export async function sendMail(to: string, subject: string, html: string): Promise<boolean> {
  try {
    const s = await getSettings();
    const map = s as unknown as Record<string, string>;
    const host = map.smtpHost || "";
    const port = Number(map.smtpPort || 587);
    const user = map.smtpUser || "";
    const pass = map.smtpPass || "";
    const from = map.smtpFrom || user;
    if (!host || !user || !pass) return false;

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({ from, to, subject, html });
    return true;
  } catch (err) {
    console.error("mail send failed", err);
    return false;
  }
}
