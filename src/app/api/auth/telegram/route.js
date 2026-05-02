import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import crypto from "crypto";
import { updateDb } from "@/lib/db";
import { sendTelegramMessage } from "@/lib/telegram-bot";
import { generateId } from "@/lib/security";
import { getAuthContext, sanitizeUser } from "@/lib/auth";
import { deleteManagedAvatarFile, LOCAL_PROFILE_AVATAR_DIR } from "@/lib/avatar-storage";
import { createOtpSession, sendOtpViaTelegram } from "@/lib/otp-auth";
import { getEmailLanguageFromRequest, resolveEmailLanguage } from "@/lib/email";
import { getRequestMetadata } from "@/lib/request-metadata";
import { createUniqueReferralCode } from "@/lib/referral";

const TELEGRAM_PROFILE_MAX_SIZE = 5 * 1024 * 1024;
const TELEGRAM_SIGNED_FIELD_EXCLUSIONS = new Set(["hash", "intent"]);

function getImageExtensionFromType(type) {
  const contentType = String(type || "").toLowerCase();
  if (contentType.includes("png")) {
    return "png";
  }
  if (contentType.includes("jpeg") || contentType.includes("jpg")) {
    return "jpg";
  }
  if (contentType.includes("webp")) {
    return "webp";
  }
  if (contentType.includes("gif")) {
    return "gif";
  }
  return "";
}

function getImageExtensionFromUrl(url) {
  const value = String(url || "").trim().toLowerCase();
  if (!value) {
    return "";
  }

  if (value.includes(".png")) {
    return "png";
  }
  if (value.includes(".jpg") || value.includes(".jpeg")) {
    return "jpg";
  }
  if (value.includes(".webp")) {
    return "webp";
  }
  if (value.includes(".gif")) {
    return "gif";
  }
  return "";
}

async function saveTelegramAvatarLocally(avatarUrl, userId) {
  const normalizedUrl = String(avatarUrl || "").trim();
  const normalizedUserId = String(userId || "").trim();
  if (!normalizedUrl || !normalizedUserId) {
    return "";
  }

  try {
    const response = await fetch(normalizedUrl, { cache: "no-store" });
    if (!response.ok) {
      console.warn("[TelegramAuth] Failed to download Telegram avatar.", {
        userId: normalizedUserId,
        status: response.status
      });
      return "";
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!buffer.length || buffer.length > TELEGRAM_PROFILE_MAX_SIZE) {
      console.warn("[TelegramAuth] Telegram avatar is empty or too large.", {
        userId: normalizedUserId,
        size: buffer.length
      });
      return "";
    }

    const extension =
      getImageExtensionFromType(response.headers.get("content-type")) || getImageExtensionFromUrl(normalizedUrl) || "jpg";

    await fs.mkdir(LOCAL_PROFILE_AVATAR_DIR, { recursive: true });
    const fileName = `${normalizedUserId}-${Date.now()}-telegram.${extension}`;
    const filePath = path.join(LOCAL_PROFILE_AVATAR_DIR, fileName);
    await fs.writeFile(filePath, buffer);
    return `/uploads/profiles/${fileName}`;
  } catch (error) {
    console.error("[TelegramAuth] Failed to save Telegram avatar locally.", {
      userId: normalizedUserId,
      error: error?.message || String(error)
    });
    return "";
  }
}

function verifyTelegramAuth(data, botToken) {
  const normalizedToken = String(botToken || "").trim();
  if (!normalizedToken || normalizedToken === "0000000000:AAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx") {
    console.error("[TelegramAuth] Token not configured or using placeholder!");
    return false;
  }

  const hash = String(data?.hash || "").trim().toLowerCase();
  if (!hash) {
    console.error("[TelegramAuth] Hash missing from payload.");
    return false;
  }

  if (!/^[a-f0-9]{64}$/i.test(hash)) {
    console.error("[TelegramAuth] Hash format is invalid.");
    return false;
  }

  const authData = Object.entries(data && typeof data === "object" ? data : {}).reduce((result, [rawKey, rawValue]) => {
    const key = String(rawKey || "").trim();
    if (!key || TELEGRAM_SIGNED_FIELD_EXCLUSIONS.has(key) || rawValue === undefined || rawValue === null) {
      return result;
    }

    result[key] = String(rawValue);
    return result;
  }, {});

  const authDate = authData.auth_date;
  const id = authData.id;

  if (!id || !authDate) {
    console.error("[TelegramAuth] Missing required fields: id or auth_date.", { fields: Object.keys(authData) });
    return false;
  }

  const authTimestamp = parseInt(authDate, 10);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authTimestamp) || Math.abs(now - authTimestamp) > 86400) {
    console.error("[TelegramAuth] auth_date expired or invalid.", { now, authTimestamp, diff: now - authTimestamp });
    return false;
  }

  const dataCheckString = Object.keys(authData)
    .sort()
    .map((key) => `${key}=${authData[key]}`)
    .join("\n");

  const secretKey = crypto.createHash("sha256").update(normalizedToken).digest();
  const hmac = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  console.log("[TelegramAuth] Computing HMAC for ID:", id);
  console.log("[TelegramAuth] Data check string:\n" + dataCheckString);

  const computedHashBuffer = Buffer.from(hmac, "hex");
  const receivedHashBuffer = Buffer.from(hash, "hex");

  if (computedHashBuffer.length !== receivedHashBuffer.length || !crypto.timingSafeEqual(computedHashBuffer, receivedHashBuffer)) {
    console.warn("[TelegramAuth] HMAC mismatch!", {
      computed: hmac,
      received: hash
    });
    return false;
  }

  console.log("[TelegramAuth] SUCCESS: HMAC verification successful for ID:", id);
  return true;
}

function buildTelegramLinkSuccessMessage(name) {
  const displayName = String(name || "User").trim() || "User";
  const siteName = String(process.env.NEXT_PUBLIC_SITE_NAME || "ARYANOKOS").trim() || "ARYANOKOS";
  return `🎉 Telegram Berhasil Tertaut!

Halo ${displayName}.
Akun Telegram Anda sekarang sudah terhubung ke panel ${siteName}.

📩 Notifikasi OTP akan masuk di chat ini.
💰 Notifikasi deposit juga akan dikirim otomatis.

✨ Ketik /start untuk membuka menu bot.`;
}

export async function POST(request) {
  let payload;
  try {
    payload = await request.json();
    console.log("[TelegramAuth] Received payload:", {
      id: payload.id,
      username: payload.username,
      intent: payload.intent,
      hasHash: !!payload.hash
    });
  } catch {
    console.error("[TelegramAuth] Failed to parse payload JSON");
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }
  const requestLanguage = getEmailLanguageFromRequest(request);
  const requestMetadata = getRequestMetadata(request);

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!verifyTelegramAuth(payload, botToken)) {
    console.warn("[TelegramAuth] Verification failed for user ID:", payload.id);
    return NextResponse.json({ message: "Hash verifikasi Telegram tidak valid." }, { status: 401 });
  }

  console.log("[TelegramAuth] Verification successful for user ID:", payload.id);

  const telegramId = String(payload.id || "").trim();
  const firstName = String(payload.first_name || "");
  const lastName = String(payload.last_name || "");
  const username = String(payload.username || "");
  const photoUrl = String(payload.photo_url || "");
  const intent = String(payload.intent || "").trim().toLowerCase() === "link" ? "link" : "login";
  const displayName = username || `${firstName} ${lastName}`.trim() || `User_${telegramId.slice(-4)}`;
  console.log("[TelegramAuth] Processing verified Telegram user.", {
    telegramId,
    username,
    intent
  });

  let result;
  if (intent === "link") {
    console.log("[TelegramAuth] Intent is 'link', checking auth context...");
    const auth = await getAuthContext();
    if (auth.isSuspended) {
      console.warn("[TelegramAuth] Link denied: Account is suspended");
      return NextResponse.json({ message: "Akun kamu sedang disuspend admin." }, { status: 403 });
    }

    if (!auth.userRecord) {
      console.warn("[TelegramAuth] Link denied: No session found");
      return NextResponse.json({ message: "Session login tidak ditemukan. Silakan login ulang." }, { status: 401 });
    }

    console.log("[TelegramAuth] Linking Telegram ID", telegramId, "to user", auth.userRecord.id);
    result = await updateDb((db) => {
      const currentUser = db.users.find((item) => item.id === auth.userRecord.id);
      if (!currentUser) {
        return { error: "User tidak ditemukan.", status: 404 };
      }

      if (String(currentUser.status || "").toLowerCase() === "suspended") {
        return { error: "Akun kamu sedang disuspend admin.", status: 403 };
      }

      const telegramOwner = db.users.find((item) => item.telegramId === telegramId && item.id !== currentUser.id);
      if (telegramOwner) {
        return { error: "Akun Telegram ini sudah terhubung ke user lain.", status: 409 };
      }

      currentUser.telegramId = telegramId;
      currentUser.telegramUsername = username;
      currentUser.authProvider = currentUser.authProvider || "local";
      currentUser.language = resolveEmailLanguage(payload?.language, requestLanguage, currentUser.language, db.siteSettings?.language);

      if (!currentUser.name) {
        currentUser.name = displayName;
      }

      if (!currentUser.avatarUrl && photoUrl) {
        currentUser.avatarUrl = photoUrl;
      }

      currentUser.updatedAt = new Date().toISOString();
      console.log("[TelegramAuth] Telegram account linked in database.", {
        userId: currentUser.id,
        telegramId
      });

      return {
        user: currentUser,
        linkNotification: {
          telegramId,
          name: currentUser.name
        }
      };
    });
  } else {
    console.log("[TelegramAuth] Intent is 'login/register', processing for ID:", telegramId);
    result = await updateDb((db) => {
      let user = db.users.find((item) => item.telegramId === telegramId);

      if (!user) {
        console.log("[TelegramAuth] Creating new user for Telegram ID:", telegramId);
        user = {
          id: generateId("usr"),
          telegramId,
          telegramUsername: username,
          name: displayName,
          email: "",
          avatarUrl: photoUrl,
          balance: 0,
          role: "user",
          status: "active",
          emailVerified: true,
          language: resolveEmailLanguage(payload?.language, requestLanguage, db.siteSettings?.language),
          referralCode: "",
          createdAt: new Date().toISOString(),
          authProvider: "telegram"
        };
        user.referralCode = createUniqueReferralCode(user, db.users);
        db.users.push(user);
      } else {
        console.log("[TelegramAuth] Existing user found:", user.id);
        user.telegramUsername = username;
        user.name = displayName;
        user.language = resolveEmailLanguage(payload?.language, requestLanguage, user.language, db.siteSettings?.language);
        if (!user.avatarUrl && photoUrl) {
          user.avatarUrl = photoUrl;
        }
      }

      user.updatedAt = new Date().toISOString();
      console.log("[TelegramAuth] Telegram login/register data stored.", {
        userId: user.id,
        telegramId
      });
      return { user };
    });
  }

  if (result?.error) {
    console.warn("[TelegramAuth] Process failed:", result.error);
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  let signedInUser = result.user;
  if (photoUrl && signedInUser?.id) {
    console.log("[TelegramAuth] Saving avatar for user:", signedInUser.id);
    const localAvatarUrl = await saveTelegramAvatarLocally(photoUrl, signedInUser.id);
    if (localAvatarUrl) {
      const avatarResult = await updateDb((db) => {
        const dbUser = db.users.find((item) => item.id === signedInUser.id);
        if (!dbUser) {
          return null;
        }

        const previousAvatarUrl = String(dbUser.avatarUrl || "");
        dbUser.avatarUrl = localAvatarUrl;
        dbUser.updatedAt = new Date().toISOString();
        return { user: dbUser, previousAvatarUrl };
      });

      if (avatarResult?.user) {
        signedInUser = avatarResult.user;
        console.log("[TelegramAuth] Local avatar saved successfully.", {
          userId: signedInUser.id,
          avatarUrl: localAvatarUrl
        });
      }

      if (avatarResult?.previousAvatarUrl && avatarResult.previousAvatarUrl !== localAvatarUrl) {
        await deleteManagedAvatarFile(avatarResult.previousAvatarUrl).catch((error) =>
          console.error("[TelegramAuth] Failed to delete old avatar:", error?.message || String(error))
        );
      }
    }
  }

  if (intent === "link") {
    if (result?.linkNotification?.telegramId) {
      try {
        console.log("[TelegramAuth] Sending link success notification.", {
          userId: signedInUser?.id || null,
          telegramId: result.linkNotification.telegramId
        });
        await sendTelegramMessage(
          result.linkNotification.telegramId,
          buildTelegramLinkSuccessMessage(result.linkNotification.name),
          {
            context: `telegram-link-success:${signedInUser?.id || "unknown"}`,
            requestMetadata
          }
        );
        console.log("[TelegramAuth] Link success notification finished.", {
          userId: signedInUser?.id || null,
          telegramId: result.linkNotification.telegramId
        });
      } catch (error) {
        console.error("[TelegramAuth] Failed to send link success notification.", {
          userId: signedInUser?.id || null,
          telegramId: result.linkNotification.telegramId,
          error: error?.message || String(error)
        });
      }
    } else {
      console.warn("[TelegramAuth] Link notification skipped because telegramId is missing.", {
        userId: signedInUser?.id || null
      });
    }

    console.log("[TelegramAuth] Link process complete.");
    return NextResponse.json({
      message: "Akun Telegram berhasil dihubungkan.",
      user: sanitizeUser(signedInUser)
    });
  }

  console.log("[TelegramAuth] Creating OTP session for login...");
  
  const language = resolveEmailLanguage(payload?.language, requestLanguage, signedInUser.language);

  const deliveryMethod = "telegram";
  
  const { sessionId, otp: generatedOtp, expiresAt } = await createOtpSession(
    {
      id: signedInUser.id,
      email: signedInUser.email || "",
      name: signedInUser.name,
      avatarUrl: signedInUser.avatarUrl,
      language,
      telegramId
    },
    "telegram",
    deliveryMethod
  );

  let otpSendResult = null;
  console.log("[TelegramAuth] Sending OTP via Telegram to:", telegramId);
  otpSendResult = await sendOtpViaTelegram(telegramId, generatedOtp, language, requestMetadata);

  if (!otpSendResult || !otpSendResult.success) {
    console.warn(`[TelegramAuth] Failed to send OTP via ${deliveryMethod}:`, otpSendResult?.message || "Unknown error");
    return NextResponse.json(
      { message: "Gagal mengirim kode OTP. Silakan coba lagi." },
      { status: 500 }
    );
  }

  console.log("[TelegramAuth] OTP session created and sent via", deliveryMethod, "for user:", signedInUser.id);
  
  return NextResponse.json({
    message: `OTP telah dikirim ke Telegram Anda. Silakan verifikasi untuk melanjutkan.`,
    otpSession: sessionId,
    otpExpiresAt: expiresAt,
    otpEmail: signedInUser.email || null,
    otpMethod: deliveryMethod,
    user: sanitizeUser(signedInUser),
    requiresOtpVerification: true
  });
}
