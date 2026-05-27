import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import {
  consumeAuthRateLimit,
  getAuthRateLimitKey,
  getClientIpFromRequest
} from "@/lib/auth-rate-limit";
import { generateId, hashPassword } from "@/lib/security";
import { verifyRecaptchaToken } from "@/lib/recaptcha";
import { resolveEmailLanguage } from "@/lib/email";
import {
  containsUnsafeHtml,
  hasControlCharacters,
  isStrongPassword,
  isValidDisplayName
} from "@/lib/sanitization";
import { getRequestMetadata } from "@/lib/request-metadata";
import { normalizeReferralCode, findReferrerByCode } from "@/lib/referral";
import { createOtpSession, sendOtpViaWhatsApp } from "@/lib/otp-auth";

const REGISTER_IP_LIMIT = Object.freeze({ limit: 8, windowMs: 60 * 60 * 1000 });
const REGISTER_WA_LIMIT = Object.freeze({ limit: 3, windowMs: 60 * 60 * 1000 });

export async function POST(request) {
  let payload;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const rawName = typeof payload?.name === "string" ? payload.name : "";
  const name = rawName.trim();
  const rawWhatsapp = typeof payload?.whatsapp === "string" ? payload.whatsapp : "";
  const whatsapp = rawWhatsapp.trim().replace(/\D/g, "");
  
  let normalizedWa = whatsapp;
  if (normalizedWa.startsWith("0")) {
    normalizedWa = "62" + normalizedWa.slice(1);
  } else if (normalizedWa.startsWith("8")) {
    normalizedWa = "628" + normalizedWa.slice(1);
  }

  const password = typeof payload?.password === "string" ? payload.password : "";
  const rawReferralCode = typeof payload?.referralCode === "string" ? payload.referralCode : "";
  const referralCode = normalizeReferralCode(rawReferralCode);
  const recaptchaToken = payload?.recaptchaToken;
  const clientIp = getClientIpFromRequest(request);
  const requestMetadata = getRequestMetadata(request, { ip: clientIp });

  const ipRateLimit = consumeAuthRateLimit(getAuthRateLimitKey("register-wa:ip", clientIp), REGISTER_IP_LIMIT);
  if (ipRateLimit.limited) {
    return NextResponse.json({ message: "Terlalu banyak percobaan registrasi. Tunggu sebentar." }, { status: 429 });
  }

  if (normalizedWa) {
    const waRateLimit = consumeAuthRateLimit(getAuthRateLimitKey("register-wa:whatsapp", normalizedWa), REGISTER_WA_LIMIT);
    if (waRateLimit.limited) {
      return NextResponse.json({ message: "Terlalu banyak pendaftaran dari nomor ini. Tunggu sebentar." }, { status: 429 });
    }
  }

  if (process.env.RECAPTCHA_SECRET_KEY && recaptchaToken) {
    const recaptchaResult = await verifyRecaptchaToken(recaptchaToken);
    if (!recaptchaResult.success) {
      return NextResponse.json({ message: "Verifikasi reCAPTCHA gagal. Silakan coba lagi." }, { status: 400 });
    }
  }

  if (!name) {
    return NextResponse.json({ message: "Nama wajib diisi." }, { status: 400 });
  }

  if (name.length < 3) {
    return NextResponse.json({ message: "Nama minimal 3 karakter." }, { status: 400 });
  }

  if (hasControlCharacters(rawName) || containsUnsafeHtml(rawName) || !isValidDisplayName(name)) {
    return NextResponse.json({ message: "Nama tidak valid. Gunakan nama asli tanpa karakter spesial." }, { status: 400 });
  }

  if (!normalizedWa || normalizedWa.length < 8 || normalizedWa.length > 15) {
    return NextResponse.json({ message: "Nomor WhatsApp tidak valid." }, { status: 400 });
  }

  if (!isStrongPassword(password)) {
    return NextResponse.json(
      { message: "Password harus 8-72 karakter, mengandung huruf besar, huruf kecil, dan angka, tanpa spasi di awal/akhir." },
      { status: 400 }
    );
  }

  const db = await readDb();
  
  const existing = db.users.find((user) => user.whatsapp === normalizedWa);
  if (existing) {
    return NextResponse.json({ message: "Nomor WhatsApp sudah terdaftar." }, { status: 409 });
  }

  const referrer = referralCode ? findReferrerByCode(db.users, referralCode) : null;
  if (referralCode && !referrer) {
    return NextResponse.json({ message: "Kode referral tidak ditemukan." }, { status: 400 });
  }

  const { hash, salt } = await hashPassword(password);
  const userLanguage = resolveEmailLanguage(payload?.language, "id", db.siteSettings?.language);

  const registrationData = {
    id: generateId("usr"),
    name,
    whatsapp: normalizedWa,
    passwordHash: hash,
    passwordSalt: salt,
    role: "user",
    status: "active",
    emailVerified: false,
    whatsappVerified: true,
    balance: 0,
    language: userLanguage,
    avatarUrl: "",
    referralCode: "",
    referredBy: referrer?.id || "",
    referredByCode: referrer?.referralCode || "",
    referredAt: referrer ? new Date().toISOString() : ""
  };

  const { sessionId, otp, expiresAt } = await createOtpSession(
    registrationData,
    "whatsapp_register",
    "whatsapp"
  );

  const otpSendResult = await sendOtpViaWhatsApp(normalizedWa, otp, userLanguage, requestMetadata);

  if (!otpSendResult || !otpSendResult.success) {
    return NextResponse.json(
      { message: otpSendResult?.message || "Gagal mengirim OTP ke WhatsApp. Pastikan bot WhatsApp aktif." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    message: "Registrasi berhasil! Kode OTP telah dikirim ke WhatsApp Anda. Silakan verifikasi untuk mengaktifkan akun.",
    requiresOtpVerification: true,
    otpSession: sessionId,
    otpExpiresAt: expiresAt,
    otpMethod: "whatsapp",
    user: {
      name,
      whatsapp: normalizedWa
    }
  });
}
