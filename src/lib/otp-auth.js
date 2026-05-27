/**
 * OTP Authentication Module
 * Handles OTP generation, sending via email/Telegram, and verification
 */

import { readDb, updateDb } from "@/lib/db";
import { buildEmailRequestMetadataHtml, buildEmailWrapper, NOTICE_STYLE, resolveEmailLanguage } from "@/lib/email";
import { generateId } from "@/lib/security";
import { sendTelegramMessage, TelegramTemplates } from "@/lib/telegram-bot";
import sgMail from "@sendgrid/mail";
import { sendOtpMessage } from "@/lib/wa-bot";

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

/**
 * Generate a 6-digit OTP
 */
export function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Send OTP via Email using SendGrid
 */
export async function sendOtpViaEmail(email, otp, language = "id", requestMetadata = null) {
  if (!process.env.SENDGRID_API_KEY) {
    console.warn("[OTP] SendGrid API key not configured");
    return false;
  }

  const templates = {
    id: {
      title: "Verifikasi Login Aman",
      subject: "Kode Verifikasi Login ARYANOKOS: {OTP}",
      greeting: "Halo",
      body: "Kami menerima permintaan masuk ke akun ARYANOKOS Anda. Masukkan kode verifikasi berikut untuk menyelesaikan proses login dengan aman:",
      code: "Kode Verifikasi Anda",
      expiry: "Kode ini berlaku selama <strong>10 menit</strong>. Jangan bagikan kode ini kepada siapa pun.",
      ignore: "Bukan Anda yang mencoba masuk? Abaikan email ini dan pastikan kata sandi akun Anda tetap aman.",
      team: "Tim ARYANOKOS",
      footer: "ARYANOKOS menjaga proses akun Anda tetap praktis, aman, dan nyaman digunakan."
    },
    en: {
      title: "Secure Login Verification",
      subject: "ARYANOKOS Login Verification Code: {OTP}",
      greeting: "Hello",
      body: "We received a request to sign in to your ARYANOKOS account. Enter the verification code below to complete your login securely:",
      code: "Your Verification Code",
      expiry: "This code is valid for <strong>10 minutes</strong>. Do not share it with anyone.",
      ignore: "Didn't try to sign in? You can ignore this email and make sure your account password stays secure.",
      team: "ARYANOKOS Team",
      footer: "ARYANOKOS keeps your account experience practical, secure, and easy to use."
    }
  };

  const normalizedLanguage = resolveEmailLanguage(language);
  const t = templates[normalizedLanguage];

  const content = `
    <h2 style="margin-top: 0; margin-bottom: 14px; color: #064e3b; font-size: 24px; line-height: 1.3;">${t.greeting},</h2>
    <p style="margin: 0 0 16px; color: #334155; line-height: 1.75;">${t.body}</p>

    <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 16px; text-align: center; margin: 30px 0; padding: 24px 18px;">
      <p style="color: #047857; font-size: 12px; font-weight: 700; letter-spacing: 1px; margin: 0 0 12px 0; text-transform: uppercase;">${t.code}</p>
      <div style="font-size: 36px; line-height: 1.2; font-weight: 800; color: #065f46; letter-spacing: 6px; font-family: 'Courier New', Courier, monospace;">
        ${otp}
      </div>
    </div>

    <p style="${NOTICE_STYLE}">
      ${t.expiry}
    </p>
    ${buildEmailRequestMetadataHtml(requestMetadata, normalizedLanguage)}
    <p style="margin: 20px 0 0; color: #64748b; line-height: 1.7; font-size: 14px;">${t.ignore}</p>
    <p style="margin: 24px 0 0; font-weight: 700; color: #064e3b;">${t.team}</p>
  `;

  const htmlContent = buildEmailWrapper(t.title, content, normalizedLanguage);

  try {
    await sgMail.send({
      to: email,
      from: process.env.SENDGRID_FROM_EMAIL || "noreply@aryanokos.com",
      subject: t.subject.replace("{OTP}", otp),
      html: htmlContent,
      replyTo: process.env.SENDGRID_REPLY_TO || "support@aryanokos.com"
    });
    return { success: true };
  } catch (error) {
    console.error("[OTP] Failed to send email:", error.message);
    return { success: false, message: error.message };
  }
}

/**
 * Send OTP via Telegram Bot
 */
export async function sendOtpViaTelegram(telegramId, otp, language = "id", requestMetadata = null) {
  if (!telegramId || !otp) {
    return { success: false, message: "Missing telegramId or otp" };
  }

  try {
    const text = TelegramTemplates.loginVerification(otp);
    const result = await sendTelegramMessage(telegramId, text, {
      context: "login-otp",
      parseMode: null, // We use plain text as per template
      requestMetadata
    });

    if (!result?.ok) {
      console.error("[OTP] Telegram send failed:", result?.reason || "Unknown error");
      return { success: false, message: result?.reason || "Gagal mengirim pesan Telegram." };
    }

    return { success: true };
  } catch (error) {
    console.error("[OTP] Failed to send Telegram message:", error.message);
    return { success: false, message: error.message };
  }
}

/**
 * Send OTP via WhatsApp Bot
 */
export async function sendOtpViaWhatsApp(waNumber, otp, language = "id", requestMetadata = null) {
  if (!waNumber || !otp) {
    return { success: false, message: "Nomor WhatsApp atau OTP tidak boleh kosong." };
  }

  try {
    const text = `Kode verifikasi masuk ARYANOKOS Anda adalah: ${otp}\n\nKode ini berlaku selama 10 menit. Jangan bagikan kode ini kepada siapapun demi keamanan akun Anda.`;
    const result = await sendOtpMessage(waNumber, text, otp);

    if (!result) {
      console.error("[OTP] WhatsApp send failed");
      return { success: false, message: "Gagal mengirim OTP ke WhatsApp. Pastikan bot terhubung." };
    }

    return { success: true };
  } catch (error) {
    console.error("[OTP] Failed to send WhatsApp message:", error.message);
    return { success: false, message: error.message };
  }
}

/**
 * Create OTP Session
 * Stores temporary OAuth data that requires OTP verification
 */
export async function createOtpSession(userData, provider, deliveryMethod = "email") {
  const otp = generateOTP();
  const sessionId = generateId();
  const createdAt = Date.now();
  const expiresAt = createdAt + 10 * 60 * 1000;

  await updateDb((db) => {
    if (!db.otpSessions) {
      db.otpSessions = [];
    }
    
    db.otpSessions = db.otpSessions.filter(s => Date.now() < s.expiresAt);

    db.otpSessions.push({
      id: sessionId,
      otp,
      provider,
      userData,
      deliveryMethod,
      createdAt,
      expiresAt,
      attempts: 0,
      maxAttempts: 5
    });
  });

  return { sessionId, otp, expiresAt };
}

/**
 * Verify OTP and retrieve user data
 */
export async function verifyOtp(sessionId, otp) {
  const db = await readDb();
  const session = db.otpSessions?.find(s => s.id === sessionId);

  if (!session) {
    return { success: false, message: "Sesi OTP tidak valid atau telah kedaluwarsa." };
  }

  if (Date.now() > session.expiresAt) {
    return { success: false, message: "Kode OTP telah kedaluwarsa. Silakan login ulang." };
  }

  if (session.attempts >= session.maxAttempts) {
    return { success: false, message: "Terlalu banyak percobaan yang salah. Silakan login ulang." };
  }

  if (session.otp !== otp) {
    await updateDb((db) => {
      const s = db.otpSessions?.find(x => x.id === sessionId);
      if (s) {
        s.attempts += 1;
      }
    });
    return { success: false, message: "Kode OTP salah. Silakan coba lagi." };
  }

  await updateDb((db) => {
    db.otpSessions = (db.otpSessions || []).filter(s => s.id !== sessionId);
  });

  return {
    success: true,
    userData: session.userData,
    provider: session.provider
  };
}

/**
 * Resend OTP to user
 */
export async function resendOtp(sessionId, requestMetadata = null) {
  const db = await readDb();
  const session = db.otpSessions?.find(s => s.id === sessionId);

  if (!session) {
    return { success: false, message: "Sesi OTP tidak valid." };
  }

  const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
  const newExpiresAt = Date.now() + 10 * 60 * 1000;

  const userData = session.userData || {};
  const email = userData.email;
  const telegramId = userData.telegramId;
  const whatsapp = userData.whatsapp;
  const language = userData.language || "id";

  let otpSendResult;
  if (session.deliveryMethod === "email" && email) {
    otpSendResult = await sendOtpViaEmail(email, newOtp, language, requestMetadata);
  } else if (session.deliveryMethod === "telegram" && telegramId) {
    otpSendResult = await sendOtpViaTelegram(telegramId, newOtp, language, requestMetadata);
  } else if (session.deliveryMethod === "whatsapp" && whatsapp) {
    otpSendResult = await sendOtpViaWhatsApp(whatsapp, newOtp, language, requestMetadata);
  } else {
    return { success: false, message: "Metode pengiriman tidak valid." };
  }

  if (!otpSendResult?.success) {
    return { success: false, message: otpSendResult?.message || "Gagal mengirim ulang OTP." };
  }

  await updateDb((db) => {
    const s = db.otpSessions?.find((x) => x.id === sessionId);
    if (s) {
      s.otp = newOtp;
      s.expiresAt = newExpiresAt;
      s.attempts = 0; // Reset attempts on resend
    }
  });

  return { 
    success: true, 
    message: "Kode OTP baru telah dikirim.",
    expiresAt: newExpiresAt 
  };
}
