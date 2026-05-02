import { NextResponse } from "next/server";
import { readDb, updateDb } from "@/lib/db";
import { generateToken } from "@/lib/security";
import { getEmailLanguageFromRequest, resolveEmailLanguage, sendResetPasswordEmail } from "@/lib/email";
import { verifyRecaptchaToken } from "@/lib/recaptcha";
import { isValidEmail } from "@/lib/sanitization";
import { getRequestMetadata } from "@/lib/request-metadata";

export async function POST(req) {
  try {
    const payload = await req.json();
    const email = String(payload?.email || "").trim().toLowerCase();
    const recaptchaToken = payload?.recaptchaToken;
    const language = payload?.language;
    const requestLanguage = getEmailLanguageFromRequest(req);
    const requestMetadata = getRequestMetadata(req);

    if (!email || !isValidEmail(email)) {
      return NextResponse.json({ message: "Format email tidak valid." }, { status: 400 });
    }

    // Verify reCAPTCHA when enabled
    if (process.env.RECAPTCHA_SECRET_KEY && recaptchaToken) {
      const recaptchaResult = await verifyRecaptchaToken(recaptchaToken);
      if (!recaptchaResult.success) {
        return NextResponse.json(
          { message: "Verifikasi keamanan gagal. Silakan coba lagi." },
          { status: 400 }
        );
      }
    }

    const db = await readDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());

    if (!user) {
      return NextResponse.json({ 
        message: "Email tidak terdaftar di sistem kami.",
        statusKey: "forgot_error_not_found"
      }, { status: 404 });
    }

    const emailLanguage = resolveEmailLanguage(language, requestLanguage, user.language, db.siteSettings?.language);

    const token = generateToken();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 minutes

    await updateDb(async (db) => {
      // Clean up old tokens for this user
      db.passwordResetTokens = db.passwordResetTokens.filter((t) => t.email !== email);
      const targetUser = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if ((language || requestLanguage) && targetUser) {
        targetUser.language = emailLanguage;
        targetUser.updatedAt = new Date().toISOString();
      }
      
      db.passwordResetTokens.push({
        email,
        token,
        expiresAt,
        used: false
      });
    });

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://aryanokos.com";
    const resetLink = `${siteUrl}/reset-password?token=${token}`;

    await sendResetPasswordEmail(email, user.name || "User", resetLink, emailLanguage, requestMetadata);

    return NextResponse.json({ 
      message: "Email ditemukan! Link atur ulang kata sandi telah dikirim ke email Anda.",
      statusKey: "forgot_success_found"
    });
  } catch (error) {
    console.error("[ForgotPassword] Error:", error);
    return NextResponse.json({ message: "Terjadi kesalahan internal." }, { status: 500 });
  }
}
