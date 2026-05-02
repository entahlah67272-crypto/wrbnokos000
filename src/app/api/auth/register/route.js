import { NextResponse } from "next/server";
import { sanitizeUser } from "@/lib/auth";
import { updateDb } from "@/lib/db";
import {
  consumeAuthRateLimit,
  getAuthRateLimitKey,
  getClientIpFromRequest
} from "@/lib/auth-rate-limit";
import { generateId, generateToken, hashPassword } from "@/lib/security";
import { verifyRecaptchaToken } from "@/lib/recaptcha";
import { getEmailLanguageFromRequest, resolveEmailLanguage, sendAccountVerificationEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/site-url";
import {
  containsUnsafeHtml,
  hasControlCharacters,
  isStrongPassword,
  isValidDisplayName,
  isValidEmail,
  normalizeDisplayNameInput,
  normalizeEmailInput
} from "@/lib/sanitization";
import { extractAdminOnlyTelegramIds, notifyAdmins, TelegramTemplates } from "@/lib/telegram-bot";
import { getRequestMetadata } from "@/lib/request-metadata";
import { createUniqueReferralCode, findReferrerByCode, normalizeReferralCode } from "@/lib/referral";

const REGISTER_IP_LIMIT = Object.freeze({ limit: 8, windowMs: 60 * 60 * 1000 });
const REGISTER_EMAIL_LIMIT = Object.freeze({ limit: 3, windowMs: 60 * 60 * 1000 });

function authJson(payload, init) {
  const response = NextResponse.json(payload, init);
  response.headers.set("cache-control", "no-store");
  return response;
}

function rateLimitResponse(result) {
  const response = authJson(
    { message: "Terlalu banyak percobaan register. Tunggu sebentar lalu coba lagi." },
    { status: 429 }
  );
  response.headers.set("retry-after", String(result.retryAfterSeconds || 60));
  return response;
}

export async function POST(request) {
  let payload;

  try {
    payload = await request.json();
  } catch {
    console.error("[REGISTER] CRITICAL: Failed to parse payload JSON");
    return authJson({ message: "Payload tidak valid." }, { status: 400 });
  }

  const rawName = typeof payload?.name === "string" ? payload.name : "";
  const rawEmail = typeof payload?.email === "string" ? payload.email : "";
  const name = normalizeDisplayNameInput(rawName);
  const email = normalizeEmailInput(rawEmail);
  const password = typeof payload?.password === "string" ? payload.password : "";
  const rawReferralCode = typeof payload?.referralCode === "string" ? payload.referralCode : "";
  const referralCode = normalizeReferralCode(rawReferralCode);
  const recaptchaToken = payload?.recaptchaToken;
  const requestLanguage = getEmailLanguageFromRequest(request);
  const clientIp = getClientIpFromRequest(request);
  const requestMetadata = getRequestMetadata(request, { ip: clientIp });
  const ipRateLimit = consumeAuthRateLimit(getAuthRateLimitKey("register:ip", clientIp), REGISTER_IP_LIMIT);

  if (ipRateLimit.limited) {
    console.warn("[REGISTER] Rate limited by IP:", { clientIp });
    return rateLimitResponse(ipRateLimit);
  }

  if (email) {
    const emailRateLimit = consumeAuthRateLimit(getAuthRateLimitKey("register:email", email), REGISTER_EMAIL_LIMIT);
    if (emailRateLimit.limited) {
      console.warn("[REGISTER] Rate limited by email:", { email });
      return rateLimitResponse(emailRateLimit);
    }
  }

  console.log("[REGISTER] New request body received:", {
    email,
    hasPassword: !!password,
    hasRecaptcha: !!recaptchaToken
  });

  // Verify reCAPTCHA token if secret key is configured and the browser could issue a token.
  if (process.env.RECAPTCHA_SECRET_KEY && recaptchaToken) {
    console.log("[REGISTER] Verifying reCAPTCHA for:", email);
    const recaptchaResult = await verifyRecaptchaToken(recaptchaToken);
    if (!recaptchaResult.success) {
      console.warn("[REGISTER] FAILED: reCAPTCHA verification failed for email:", email, "Error:", recaptchaResult.error);
      return authJson({ message: "reCAPTCHA verification failed. Silakan coba lagi." }, { status: 400 });
    }
    console.log("[REGISTER] SUCCESS: reCAPTCHA verified for:", email);
  } else if (process.env.RECAPTCHA_SECRET_KEY) {
    console.warn("[REGISTER] reCAPTCHA token unavailable, continuing with rate limit protections:", { email });
  }

  if (!name) {
    console.warn("[REGISTER] FAILED: Empty display name");
    return authJson({ message: "Nama wajib diisi." }, { status: 400 });
  }

  if (name.length < 3) {
    console.warn("[REGISTER] FAILED: Display name too short:", name);
    return authJson({ message: "Nama minimal 3 karakter." }, { status: 400 });
  }

  if (hasControlCharacters(rawName) || containsUnsafeHtml(rawName) || !isValidDisplayName(name)) {
    console.warn("[REGISTER] FAILED: Invalid display name format:", name);
    return authJson({ message: "Nama tidak valid. Gunakan nama asli tanpa karakter spesial." }, { status: 400 });
  }

  if (!email || hasControlCharacters(rawEmail) || containsUnsafeHtml(rawEmail) || !isValidEmail(email)) {
    console.warn("[REGISTER] FAILED: Invalid email format:", email);
    return authJson({ message: "Format email tidak valid." }, { status: 400 });
  }

  if (!isStrongPassword(password)) {
    console.warn("[REGISTER] FAILED: Weak password for:", email);
    return authJson(
      { message: "Password harus 8-72 karakter, mengandung huruf besar, huruf kecil, dan angka, tanpa spasi di awal/akhir." },
      { status: 400 }
    );
  }

  if (rawReferralCode && !referralCode) {
    return authJson({ message: "Kode referral tidak valid." }, { status: 400 });
  }



  const created = await updateDb(async (db) => {
    const existing = db.users.find((user) => user.email === email);
    if (existing) {
      return { error: "Email sudah terdaftar." };
    }

    const referrer = referralCode ? findReferrerByCode(db.users, referralCode) : null;
    if (referralCode && !referrer) {
      return { error: "Kode referral tidak ditemukan.", status: 400 };
    }

    const { hash, salt } = await hashPassword(password);
    const verificationToken = generateToken();
    const userLanguage = resolveEmailLanguage(payload?.language, requestLanguage, db.siteSettings?.language);
    
    const user = {
      id: generateId("usr"),
      name,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      role: "user",
      status: "active",
      emailVerified: false,
      balance: 0,
      language: userLanguage,
      avatarUrl: "",
      referralCode: "",
      referredBy: referrer?.id || "",
      referredByCode: referrer?.referralCode || "",
      referredAt: referrer ? new Date().toISOString() : "",
      createdAt: new Date().toISOString()
    };
    user.referralCode = createUniqueReferralCode(user, db.users);

    db.users.push(user);
    
    // Save verification token
    if (!Array.isArray(db.accountVerificationTokens)) {
      db.accountVerificationTokens = [];
    }
    db.accountVerificationTokens.push({
      userId: user.id,
      token: verificationToken,
      createdAt: new Date().toISOString()
    });

    return { user, verificationToken, adminTelegramIds: extractAdminOnlyTelegramIds(db) };
  });

  if (created?.error) {
    console.warn("[REGISTER] Registration failed:", created.error, "Email:", email);
    return authJson({ message: created.error }, { status: 409 });
  }

  // Notify Admins
  try {
    notifyAdmins(
      created.adminTelegramIds,
      TelegramTemplates.adminNewUserNotify(name, email),
      { context: `register:${created.user.id}`, requestMetadata }
    );
  } catch (err) {
    console.error("[Register] Admin notification error:", err);
  }

  console.log("[REGISTER] New user registered (pending verification):", { id: created.user.id, email: created.user.email });

  try {
    const siteUrl = getSiteUrl();
    const verificationLink = `${siteUrl}/verify-account?token=${created.verificationToken}`;
    await sendAccountVerificationEmail(email, name, verificationLink, created.user.language, requestMetadata);
  } catch (emailError) {
    console.error("[REGISTER] Failed to send verification email:", emailError);
    // Continue anyway, user can maybe resend later or admin can help
  }

  return authJson({
    message: "Registrasi berhasil! Silakan cek email Anda untuk memverifikasi akun sebelum login.",
    requireVerification: true,
    user: sanitizeUser(created.user)
  });
}
