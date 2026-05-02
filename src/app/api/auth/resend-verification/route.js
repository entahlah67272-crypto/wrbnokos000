import { NextResponse } from "next/server";
import { readDb, updateDb } from "@/lib/db";
import { generateToken } from "@/lib/security";
import { getEmailLanguageFromRequest, resolveEmailLanguage, sendAccountVerificationEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/site-url";
import { getRequestMetadata } from "@/lib/request-metadata";

export async function POST(req) {
  try {
    const { email, language } = await req.json();
    const requestLanguage = getEmailLanguageFromRequest(req);
    const requestMetadata = getRequestMetadata(req);
    console.log("[RESEND-VERIFY] Request for:", email);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.warn("[RESEND-VERIFY] FAILED: Invalid email format", email);
      return NextResponse.json({ message: "Format email tidak valid." }, { status: 400 });
    }

    const targetEmail = email.toLowerCase().trim();
    const db = await readDb();
    const user = db.users.find((u) => u.email.toLowerCase() === targetEmail);

    if (!user) {
      // Don't reveal if user exists or not for security, but we can give a generic success
      return NextResponse.json({ message: "Jika email terdaftar dan belum diverifikasi, link baru telah dikirim." });
    }

    if (user.emailVerified) {
      return NextResponse.json({ message: "Email ini sudah diverifikasi. Silakan login langsung." });
    }

    const emailLanguage = resolveEmailLanguage(language, requestLanguage, user.language, db.siteSettings?.language);
    const verificationToken = generateToken();

    await updateDb(async (db) => {
      if (!Array.isArray(db.accountVerificationTokens)) {
        db.accountVerificationTokens = [];
      }
      
      // Hapus token lama milik user ini
      db.accountVerificationTokens = db.accountVerificationTokens.filter((r) => r.userId !== user.id);
      
      db.accountVerificationTokens.push({
        userId: user.id,
        token: verificationToken,
        createdAt: new Date().toISOString()
      });

      const targetUser = db.users.find((item) => item.id === user.id);
      if ((language || requestLanguage) && targetUser) {
        targetUser.language = emailLanguage;
        targetUser.updatedAt = new Date().toISOString();
      }
    });

    try {
      const siteUrl = getSiteUrl();
      const verificationLink = `${siteUrl}/verify-account?token=${verificationToken}`;
      await sendAccountVerificationEmail(targetEmail, user.name, verificationLink, emailLanguage, requestMetadata);
    } catch (emailError) {
      console.error("[RESEND-VERIFY] Failed to send email:", emailError);
      return NextResponse.json({ message: "Gagal mengirim email verifikasi. Silakan hubungi admin." }, { status: 500 });
    }

    return NextResponse.json({ 
      message: "Link verifikasi baru telah dikirim ke email Anda. Silakan cek kotak masuk atau folder spam." 
    });
  } catch (error) {
    console.error("[RESEND-VERIFY] Error:", error);
    return NextResponse.json({ message: "Gagal memproses permintaan resend verifikasi." }, { status: 500 });
  }
}
