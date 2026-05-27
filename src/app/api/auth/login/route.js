import { NextResponse } from "next/server";
import { createSession, sanitizeUser, setSessionCookie } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import {
  consumeAuthRateLimit,
  getAuthRateLimitKey,
  getClientIpFromRequest,
  resetAuthRateLimit
} from "@/lib/auth-rate-limit";
import {
  canVerifyPasswordHash,
  hashPassword,
  shouldUpgradePasswordHash,
  verifyPassword
} from "@/lib/security";
import { verifyRecaptchaToken } from "@/lib/recaptcha";
import { containsUnsafeHtml, hasControlCharacters, isValidEmail, normalizeEmailInput } from "@/lib/sanitization";
import { createOtpSession, sendOtpViaTelegram, sendOtpViaEmail } from "@/lib/otp-auth";
import { getEmailLanguageFromRequest, resolveEmailLanguage } from "@/lib/email";
import { getRequestMetadata } from "@/lib/request-metadata";

const LOGIN_IP_LIMIT = Object.freeze({ limit: 30, windowMs: 15 * 60 * 1000 });
const LOGIN_EMAIL_LIMIT = Object.freeze({ limit: 8, windowMs: 15 * 60 * 1000 });

function authJson(payload, init) {
  const response = NextResponse.json(payload, init);
  response.headers.set("cache-control", "no-store");
  return response;
}

function rateLimitResponse(result) {
  const response = authJson(
    { message: "Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi." },
    { status: 429 }
  );
  response.headers.set("retry-after", String(result.retryAfterSeconds || 60));
  return response;
}

function pickFirstCredentialValue(user, keys) {
  for (const key of keys) {
    const value = user?.[key];
    if (typeof value === "string") {
      const normalized = value.trim();
      if (normalized) {
        return normalized;
      }
    }
  }

  return "";
}

function resolvePasswordHash(user) {
  return pickFirstCredentialValue(user, ["passwordHash", "password", "pass"]);
}

function resolvePasswordSalt(user) {
  return pickFirstCredentialValue(user, ["passwordSalt", "salt", "password_salt", "legacySalt"]);
}

function getSocialProviderLoginMessage(user) {
  if (user?.googleId) {
    return "Akun ini terdaftar lewat Google. Gunakan tombol Masuk dengan Google.";
  }

  if (user?.telegramId) {
    return "Akun ini terdaftar lewat Telegram. Gunakan tombol Login dengan Telegram.";
  }

  if (user?.githubId) {
    return "Akun ini terdaftar lewat GitHub. Gunakan tombol Masuk dengan GitHub.";
  }

  return "";
}

export async function POST(request) {
  let payload;

  try {
    payload = await request.json();
  } catch {
    console.error("[LOGIN] CRITICAL: Failed to parse payload JSON");
    return authJson({ message: "Payload tidak valid." }, { status: 400 });
  }

  const rawEmail = typeof payload?.email === "string" ? payload.email : "";
  const email = normalizeEmailInput(rawEmail);
  const password = typeof payload?.password === "string" ? payload.password : "";
  const recaptchaToken = payload?.recaptchaToken;
  const requestLanguage = getEmailLanguageFromRequest(request);
  const clientIp = getClientIpFromRequest(request);
  const requestMetadata = getRequestMetadata(request, { ip: clientIp });
  const ipRateLimitKey = getAuthRateLimitKey("login:ip", clientIp);
  const emailRateLimitKey = email ? getAuthRateLimitKey("login:email", email) : "";
  const ipRateLimit = consumeAuthRateLimit(ipRateLimitKey, LOGIN_IP_LIMIT);

  if (ipRateLimit.limited) {
    console.warn("[LOGIN] Rate limited by IP:", { clientIp });
    return rateLimitResponse(ipRateLimit);
  }

  if (emailRateLimitKey) {
    const emailRateLimit = consumeAuthRateLimit(emailRateLimitKey, LOGIN_EMAIL_LIMIT);
    if (emailRateLimit.limited) {
      console.warn("[LOGIN] Rate limited by email:", { email });
      return rateLimitResponse(emailRateLimit);
    }
  }

  console.log("[LOGIN] New login attempt:", {
    email,
    hasPassword: !!password,
    hasRecaptcha: !!recaptchaToken
  });

  // Verify reCAPTCHA token if secret key is configured and the browser could issue a token.
  if (process.env.RECAPTCHA_SECRET_KEY && recaptchaToken) {
    console.log("[LOGIN] Verifying reCAPTCHA for:", email);
    const recaptchaResult = await verifyRecaptchaToken(recaptchaToken);
    if (!recaptchaResult.success) {
      console.warn("[LOGIN] FAILED: reCAPTCHA verification failed for email:", email, "Error:", recaptchaResult.error);
      return authJson({ message: "reCAPTCHA verification failed. Silakan coba lagi." }, { status: 400 });
    }
    console.log("[LOGIN] SUCCESS: reCAPTCHA verified for:", email);
  } else if (process.env.RECAPTCHA_SECRET_KEY) {
    console.warn("[LOGIN] reCAPTCHA token unavailable, continuing with rate limit protections:", { email });
  }

  if (!email || hasControlCharacters(rawEmail) || containsUnsafeHtml(rawEmail) || !isValidEmail(email)) {
    console.warn("[LOGIN] Invalid email format:", { email });
    return authJson({ message: "Format email tidak valid." }, { status: 400 });
  }

  if (!password || password.length > 256 || hasControlCharacters(password)) {
    console.warn("[LOGIN] Missing email or password:", { email, hasPassword: !!password });
    return authJson({ message: "Email dan password wajib diisi." }, { status: 400 });
  }

  const db = await readDb();
  const user = db.users.find((item) => item.email === email);
  if (!user) {
    console.warn("[LOGIN] User not found for email:", email);
    return authJson({ message: "Email atau password salah." }, { status: 401 });
  }

  console.log("[LOGIN] Attempting login for user:", { id: user.id, email: user.email });

  const language = resolveEmailLanguage(payload?.language, requestLanguage, user.language, db.siteSettings?.language);

  if (String(user.status || "").toLowerCase() === "suspended") {
    console.warn("[LOGIN] Login denied: Account is suspended", { id: user.id, email: user.email });
    return authJson({ message: "Akun ini sedang disuspend admin." }, { status: 403 });
  }

  if (user.emailVerified === false) {
    console.warn("[LOGIN] Login denied: Email not verified", { id: user.id, email: user.email });
    return authJson({ 
      message: "Email belum diverifikasi. Silakan cek kotak masuk email Anda untuk link verifikasi.",
      requireVerification: true 
    }, { status: 403 });
  }

  const resolvedPasswordHash = resolvePasswordHash(user);
  const resolvedPasswordSalt = resolvePasswordSalt(user);

  if (!canVerifyPasswordHash(resolvedPasswordHash, resolvedPasswordSalt)) {
    const providerMsg = getSocialProviderLoginMessage(user);
    if (providerMsg) {
      console.warn("[LOGIN] Login denied: Social account requires social login", { id: user.id, email: user.email });
      return authJson({ message: providerMsg }, { status: 400 });
    }

    console.warn("[LOGIN] Login denied: Legacy credentials cannot be verified", {
      id: user.id,
      email: user.email,
      hasHash: Boolean(resolvedPasswordHash),
      hasSalt: Boolean(resolvedPasswordSalt)
    });
    return authJson({
      message: "Format password akun lama tidak bisa diverifikasi otomatis. Silakan reset password dulu lewat menu lupa password.",
      requirePasswordReset: true
    }, { status: 400 });
  }

  const validPassword = await verifyPassword(password, resolvedPasswordHash, resolvedPasswordSalt);
  if (!validPassword) {
    console.warn("[LOGIN] FAILED: Invalid password provided for:", { id: user.id, email: user.email });
    return authJson({ message: "Email atau password salah." }, { status: 401 });
  }
  console.log("[LOGIN] SUCCESS: Password verified for:", user.email);
  resetAuthRateLimit(emailRateLimitKey);

  if ((payload?.language || requestLanguage) && user.language !== language) {
    try {
      await updateDb((db) => {
        const userToUpdate = db.users.find((u) => u.id === user.id);
        if (userToUpdate) {
          userToUpdate.language = language;
          userToUpdate.updatedAt = new Date().toISOString();
        }
      });
      user.language = language;
    } catch (languageUpdateError) {
      console.error("[LOGIN] Failed to sync user language:", languageUpdateError);
    }
  }

  // Auto-upgrade legacy password storage to Bcrypt
  if (shouldUpgradePasswordHash(resolvedPasswordHash, resolvedPasswordSalt)) {
    console.log("[LOGIN] Upgrading legacy password hash to Bcrypt for user:", user.id);
    try {
      const { hash: newHash, salt: newSalt } = await hashPassword(password);
      await updateDb((db) => {
        const userToUpdate = db.users.find((u) => u.id === user.id);
        if (userToUpdate) {
          userToUpdate.passwordHash = newHash;
          userToUpdate.passwordSalt = newSalt; // Bcrypt includes salt in hash, but we keep this for consistency with schema
          delete userToUpdate.password;
          delete userToUpdate.pass;
          delete userToUpdate.salt;
          delete userToUpdate.password_salt;
          delete userToUpdate.legacySalt;
          userToUpdate.updatedAt = new Date().toISOString();
        }
      });
    } catch (upgradeError) {
      console.error("[LOGIN] Failed to upgrade password hash:", upgradeError);
      // We don't block login if upgrade fails, we'll try again next time
    }
  }

  console.log("[LOGIN] Password verified, checking for Telegram OTP requirements...");

  // If user has telegram linked, require OTP automatically
  if (user.telegramId) {
    console.log("[LOGIN] User has Telegram linked, generating OTP session...", { telegramId: user.telegramId });
    
    try {
      const deliveryMethod = user.email ? "email" : "telegram";
      const { sessionId, otp: generatedOtp, expiresAt } = await Promise.race([
        createOtpSession(
          {
            id: user.id,
            email: user.email,
            name: user.name,
            avatarUrl: user.avatarUrl,
            language,
            telegramId: user.telegramId
          },
          "credentials", 
          deliveryMethod
        ),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error("OTP session creation timeout")), 10_000)
        )
      ]);

      let otpSendResult;
      if (deliveryMethod === "telegram") {
        otpSendResult = await Promise.race([
          sendOtpViaTelegram(user.telegramId, generatedOtp, language, requestMetadata),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Telegram OTP send timeout")), 10_000)
          )
        ]);
      } else {
        otpSendResult = await Promise.race([
          sendOtpViaEmail(user.email, generatedOtp, language, requestMetadata),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Email OTP send timeout")), 10_000)
          )
        ]);
      }
      
      if (otpSendResult?.success) {
        console.log(`[LOGIN] OTP sent successfully via ${deliveryMethod} to:`, deliveryMethod === "telegram" ? user.telegramId : user.email);
        return authJson({
          message: `Verifikasi login keamanan tambahan. Kode OTP telah dikirim ke ${deliveryMethod === "telegram" ? "Telegram" : "email"} Anda.`,
          requiresOtpVerification: true,
          otpSession: sessionId,
          otpExpiresAt: expiresAt,
          otpEmail: user.email,
          otpMethod: deliveryMethod,
          user: sanitizeUser(user)
        });
      } else {
        // SECURITY: If OTP delivery fails, block login to preserve the 2FA guarantee.
        // Silently proceeding would allow anyone to bypass 2FA by exploiting delivery failures.
        console.error("[LOGIN] BLOCKED: OTP gagal dikirim ke user dengan 2FA aktif.", {
          id: user.id,
          email: user.email,
          deliveryMethod,
          reason: otpSendResult?.message
        });
        return authJson({
          message: `Gagal mengirim kode OTP ke ${deliveryMethod === "telegram" ? "Telegram" : "email"} Anda. Pastikan akun ${deliveryMethod === "telegram" ? "Telegram" : "email"} aktif dan coba lagi.`
        }, { status: 503 });
      }
    } catch (otpError) {
      // SECURITY: On OTP process error, block login — do NOT fall through to session creation.
      console.error("[LOGIN] BLOCKED: Error dalam proses OTP untuk user dengan 2FA aktif:", otpError?.message);
      return authJson({
        message: "Gagal memproses verifikasi dua langkah. Silakan coba login lagi dalam beberapa saat."
      }, { status: 503 });
    }
  }

  console.log("[LOGIN] Creating session for user:", user.id);

  const userAgent = request.headers.get("user-agent") || "unknown";
  const ip = clientIp;

  const { token, expiresAt } = await createSession(user.id, { userAgent, ip, provider: "credentials" });
  const response = authJson({
    message: "Login berhasil.",
    user: sanitizeUser(user)
  });

  setSessionCookie(response, token, expiresAt);
  return response;
}
