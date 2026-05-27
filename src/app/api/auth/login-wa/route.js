import { NextResponse } from "next/server";
import { sanitizeUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import {
  consumeAuthRateLimit,
  getAuthRateLimitKey,
  getClientIpFromRequest
} from "@/lib/auth-rate-limit";
import { verifyRecaptchaToken } from "@/lib/recaptcha";
import { createOtpSession, sendOtpViaWhatsApp } from "@/lib/otp-auth";
import { getRequestMetadata } from "@/lib/request-metadata";

const LOGIN_IP_LIMIT = Object.freeze({ limit: 30, windowMs: 15 * 60 * 1000 });
const LOGIN_WA_LIMIT = Object.freeze({ limit: 5, windowMs: 15 * 60 * 1000 });

function normalizeWhatsAppNumber(num) {
  let cleaned = String(num || "").trim().replace(/\D/g, "");
  if (cleaned.startsWith("0")) {
    cleaned = "62" + cleaned.slice(1);
  } else if (cleaned.startsWith("8")) {
    cleaned = "628" + cleaned.slice(1);
  }
  return cleaned;
}

export async function POST(request) {
  let payload;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const rawWhatsapp = typeof payload?.whatsapp === "string" ? payload.whatsapp : "";
  const whatsapp = normalizeWhatsAppNumber(rawWhatsapp);
  const recaptchaToken = payload?.recaptchaToken;
  const clientIp = getClientIpFromRequest(request);
  const requestMetadata = getRequestMetadata(request, { ip: clientIp });

  const ipRateLimit = consumeAuthRateLimit(getAuthRateLimitKey("login-wa:ip", clientIp), LOGIN_IP_LIMIT);
  if (ipRateLimit.limited) {
    return NextResponse.json(
      { message: "Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi." },
      { status: 429 }
    );
  }

  if (!whatsapp || whatsapp.length < 8 || whatsapp.length > 15) {
    return NextResponse.json({ message: "Nomor WhatsApp tidak valid." }, { status: 400 });
  }

  const waRateLimit = consumeAuthRateLimit(getAuthRateLimitKey("login-wa:number", whatsapp), LOGIN_WA_LIMIT);
  if (waRateLimit.limited) {
    return NextResponse.json(
      { message: "Terlalu banyak permintaan OTP untuk nomor ini. Tunggu sebentar." },
      { status: 429 }
    );
  }

  if (process.env.RECAPTCHA_SECRET_KEY && recaptchaToken) {
    const recaptchaResult = await verifyRecaptchaToken(recaptchaToken);
    if (!recaptchaResult.success) {
      return NextResponse.json({ message: "Verifikasi reCAPTCHA gagal. Silakan coba lagi." }, { status: 400 });
    }
  }

  const db = await readDb();
  const user = db.users.find((u) => u.whatsapp === whatsapp);

  if (!user) {
    return NextResponse.json(
      { message: "Nomor WhatsApp belum terdaftar. Silakan lakukan pendaftaran terlebih dahulu." },
      { status: 404 }
    );
  }

  if (String(user.status || "").toLowerCase() === "suspended") {
    return NextResponse.json({ message: "Akun Anda ditangguhkan oleh admin." }, { status: 403 });
  }

  const { sessionId, otp, expiresAt } = await createOtpSession(
    {
      id: user.id,
      email: user.email || "",
      whatsapp: user.whatsapp,
      name: user.name,
      avatarUrl: user.avatarUrl,
      language: user.language || "id"
    },
    "whatsapp",
    "whatsapp"
  );

  const otpSendResult = await sendOtpViaWhatsApp(user.whatsapp, otp, user.language || "id", requestMetadata);

  if (!otpSendResult || !otpSendResult.success) {
    return NextResponse.json(
      { message: otpSendResult?.message || "Gagal mengirim OTP ke WhatsApp. Pastikan bot WhatsApp aktif." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    message: "OTP telah dikirim ke WhatsApp Anda. Silakan verifikasi untuk melanjutkan.",
    otpSession: sessionId,
    otpExpiresAt: expiresAt,
    otpMethod: "whatsapp",
    user: sanitizeUser(user),
    requiresOtpVerification: true
  });
}
