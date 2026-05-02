import { promises as fs } from "fs";
import path from "path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { updateDb } from "@/lib/db";
import { createOtpSession, sendOtpViaEmail, sendOtpViaTelegram } from "@/lib/otp-auth";
import {
  GOOGLE_OAUTH_INTENT_COOKIE,
  GOOGLE_OAUTH_STATE_COOKIE,
  clearGoogleOauthCookies,
  getGoogleIntentPath,
  getGoogleOAuthConfig,
  normalizeGoogleIntent
} from "@/lib/google-auth";
import { getEmailLanguageFromRequest, resolveEmailLanguage } from "@/lib/email";
import { generateId } from "@/lib/security";
import { getRequestMetadata } from "@/lib/request-metadata";
import { createUniqueReferralCode } from "@/lib/referral";
import { resolveSiteUrl } from "@/lib/site-url";
import { resolvePublicUploadsPath } from "@/lib/runtime-paths";

const GOOGLE_PROFILE_UPLOAD_DIR = resolvePublicUploadsPath("profiles");
const GOOGLE_PROFILE_MAX_SIZE = 5 * 1024 * 1024;

async function fetchGoogleTokens({ code, clientId, clientSecret, redirectUri }) {
  try {
    const payload = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code"
    });

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: payload.toString(),
      cache: "no-store"
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.access_token) {
      return null;
    }

    return data;
  } catch {
    return null;
  }
}

async function fetchGoogleUser(accessToken) {
  try {
    const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: {
        Authorization: `Bearer ${accessToken}`
      },
      cache: "no-store"
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return null;
    }

    return data;
  } catch {
    return null;
  }
}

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

async function saveGoogleAvatarLocally(avatarUrl, userId) {
  const normalizedUrl = String(avatarUrl || "").trim();
  if (!normalizedUrl || !userId) {
    return "";
  }

  try {
    const response = await fetch(normalizedUrl, { cache: "no-store" });
    if (!response.ok) {
      return "";
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!buffer.length || buffer.length > GOOGLE_PROFILE_MAX_SIZE) {
      return "";
    }

    const extension =
      getImageExtensionFromType(response.headers.get("content-type")) || getImageExtensionFromUrl(normalizedUrl) || "jpg";

    await fs.mkdir(GOOGLE_PROFILE_UPLOAD_DIR, { recursive: true });
    const fileName = `${userId}-${Date.now()}-google.${extension}`;
    const filePath = path.join(GOOGLE_PROFILE_UPLOAD_DIR, fileName);
    await fs.writeFile(filePath, buffer);
    return `/uploads/profiles/${fileName}`;
  } catch {
    return "";
  }
}

function buildErrorRedirect(request, intent, errorCode) {
  const baseUrl = resolveSiteUrl(request.url);
  const url = new URL(getGoogleIntentPath(intent), baseUrl);
  url.searchParams.set("oauth_error", errorCode);
  return url;
}

function buildProfileRedirect(request, queryKey, value) {
  const baseUrl = resolveSiteUrl(request.url);
  const url = new URL("/profile", baseUrl);
  url.searchParams.set(queryKey, value);
  return url;
}

export async function GET(request) {
  const url = new URL(request.url);
  const cookieStore = await cookies();
  const requestLanguage = getEmailLanguageFromRequest(request);
  const intent = normalizeGoogleIntent(cookieStore.get(GOOGLE_OAUTH_INTENT_COOKIE)?.value);
  const stateFromCookie = cookieStore.get(GOOGLE_OAUTH_STATE_COOKIE)?.value;

  function redirectWithError(errorCode) {
    console.warn("[GOOGLE-OAUTH] Redirecting with error:", errorCode, "Intent:", intent);
    const response = NextResponse.redirect(buildErrorRedirect(request, intent, errorCode));
    clearGoogleOauthCookies(response);
    return response;
  }

  console.log("[GOOGLE-OAUTH] Starting callback processing. Intent:", intent);

  const config = getGoogleOAuthConfig(request.url);
  if (!config) {
    return redirectWithError("google_config");
  }

  const providerError = url.searchParams.get("error");
  if (providerError) {
    return redirectWithError(providerError === "access_denied" ? "google_denied" : "google_failed");
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !stateFromCookie || stateFromCookie !== state) {
    return redirectWithError("google_state");
  }

  const tokenData = await fetchGoogleTokens({
    code,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: config.redirectUri
  });
  if (!tokenData) {
    return redirectWithError("google_token");
  }

  const googleUser = await fetchGoogleUser(tokenData.access_token);
  if (!googleUser) {
    return redirectWithError("google_userinfo");
  }

  console.log("[GOOGLE-OAUTH] User info fetched for:", googleUser.email);

  const email = String(googleUser.email || "")
    .trim()
    .toLowerCase();
  const googleId = String(googleUser.sub || "").trim();
  const picture = String(googleUser.picture || "").trim();
  const nameFromGoogle = String(googleUser.name || "").trim();
  const fallbackName = email.includes("@") ? email.split("@")[0] : "Google User";
  const name = nameFromGoogle || fallbackName;

  if (!email || !googleId) {
    return redirectWithError("google_no_email");
  }

  if (intent === "link") {
    const auth = await getAuthContext(cookieStore);
    if (auth.isSuspended) {
      return redirectWithError("google_suspended");
    }

    if (!auth.userRecord) {
      const response = NextResponse.redirect(new URL("/login?oauth_error=google_link_session", resolveSiteUrl(request.url)));
      clearGoogleOauthCookies(response);
      return response;
    }

    let linkedUser = null;
    const linkedResult = await updateDb((db) => {
      const currentUser = db.users.find((item) => item.id === auth.userRecord.id);
      if (!currentUser) {
        return { error: "google_link_session" };
      }

      if (String(currentUser.status || "").toLowerCase() === "suspended") {
        return { error: "google_suspended" };
      }

      const googleOwner = db.users.find((item) => item.googleId === googleId && item.id !== currentUser.id);
      if (googleOwner) {
        return { error: "google_conflict" };
      }

      const emailOwner = db.users.find((item) => item.email === email && item.id !== currentUser.id);
      if (emailOwner) {
        return { error: "google_email_conflict" };
      }

      currentUser.googleId = googleId;
      currentUser.googleEmail = email;
      currentUser.authProvider = currentUser.authProvider || "local";
      currentUser.language = resolveEmailLanguage(requestLanguage, currentUser.language, db.siteSettings?.language);

      if (!currentUser.email) {
        currentUser.email = email;
      }

      if (!currentUser.name && name) {
        currentUser.name = name;
      }

      if (!currentUser.avatarUrl && picture) {
        currentUser.avatarUrl = picture;
      }

      currentUser.updatedAt = new Date().toISOString();
      linkedUser = currentUser;
      return { user: currentUser };
    });

    if (!linkedResult?.user) {
      return redirectWithError(linkedResult?.error || "google_failed");
    }

    if (picture && linkedUser?.id) {
      const localAvatarUrl = await saveGoogleAvatarLocally(picture, linkedUser.id);
      if (localAvatarUrl) {
        const avatarResult = await updateDb((db) => {
          const dbUser = db.users.find((user) => user.id === linkedUser.id);
          if (!dbUser) {
            return null;
          }

          dbUser.avatarUrl = localAvatarUrl;
          dbUser.updatedAt = new Date().toISOString();
          return { user: dbUser };
        });

        if (avatarResult?.user) {
          linkedUser = avatarResult.user;
        }
      }
    }

    const response = NextResponse.redirect(buildProfileRedirect(request, "account_linked", "google"));
    clearGoogleOauthCookies(response);
    return response;
  }

  const result = await updateDb((db) => {
    let existing = db.users.find((user) => user.googleId === googleId);

    if (!existing) {
      existing = db.users.find((user) => user.email === email);
    }

    if (existing) {
      if (String(existing.status || "").toLowerCase() === "suspended") {
        return { error: "suspended" };
      }

      existing.googleId = existing.googleId || googleId;
      existing.googleEmail = email;
      existing.authProvider = existing.authProvider || "local";
      existing.language = resolveEmailLanguage(requestLanguage, existing.language, db.siteSettings?.language);
      if (!existing.email) {
        existing.email = email;
      }
      if (!existing.name && name) {
        existing.name = name;
      }
      if (!existing.avatarUrl && picture) {
        existing.avatarUrl = picture;
      }
      existing.updatedAt = new Date().toISOString();
      return { user: existing };
    }

    const user = {
      id: generateId("usr"),
      name,
      email,
      passwordHash: "",
      passwordSalt: "",
      role: "user",
      status: "active",
      emailVerified: true,
      balance: 0,
      language: resolveEmailLanguage(requestLanguage, db.siteSettings?.language),
      avatarUrl: picture || "",
      googleId,
      googleEmail: email,
      authProvider: "google",
      referralCode: "",
      createdAt: new Date().toISOString()
    };
    user.referralCode = createUniqueReferralCode(user, db.users);

    console.log("[GOOGLE-OAUTH] Registering new user via Google:", user.email);
    db.users.push(user);
    return { user };
  });

  if (!result?.user && result?.error !== "suspended") {
    console.warn("[GOOGLE-OAUTH] Process failed:", result?.error);
  }

  if (!result?.user) {
    return redirectWithError(result?.error || "google_failed");
  }

  let signedInUser = result.user;
  const canPersistGoogleAvatar =
    picture && (!signedInUser.avatarUrl || String(signedInUser.avatarUrl).startsWith("http://") || String(signedInUser.avatarUrl).startsWith("https://"));

  if (canPersistGoogleAvatar) {
    const localAvatarUrl = await saveGoogleAvatarLocally(picture, signedInUser.id);
    if (localAvatarUrl) {
      const avatarResult = await updateDb((db) => {
        const dbUser = db.users.find((user) => user.id === signedInUser.id);
        if (!dbUser) {
          return null;
        }

        dbUser.avatarUrl = localAvatarUrl;
        dbUser.updatedAt = new Date().toISOString();
        return { user: dbUser };
      });

      if (avatarResult?.user) {
        signedInUser = avatarResult.user;
      }
    }
  }

  const requestMetadata = getRequestMetadata(request);

  const language = resolveEmailLanguage(requestLanguage, signedInUser.language);

  const deliveryMethod = signedInUser.email ? "email" : "telegram";
  const { sessionId, otp: generatedOtp, expiresAt } = await createOtpSession(
    {
      id: signedInUser.id,
      email: signedInUser.email,
      name: signedInUser.name,
      avatarUrl: signedInUser.avatarUrl,
      language,
      googleId,
      telegramId: signedInUser.telegramId
    },
    "google",
    deliveryMethod
  );

  let otpSendResult;
  if (deliveryMethod === "telegram" && signedInUser.telegramId) {
    otpSendResult = await sendOtpViaTelegram(signedInUser.telegramId, generatedOtp, language, requestMetadata);
  } else {
    otpSendResult = await sendOtpViaEmail(signedInUser.email, generatedOtp, language, requestMetadata);
  }

  if (!otpSendResult?.success) {
    console.error(`[GOOGLE-OAUTH] Failed to send OTP via ${deliveryMethod}:`, otpSendResult?.message || "Unknown error");
    return redirectWithError(`google_otp_${deliveryMethod}`);
  }

  const baseUrl = resolveSiteUrl(request.url);
  const loginUrl = new URL("/login", baseUrl);
  loginUrl.searchParams.set("otp_session", sessionId);
  loginUrl.searchParams.set("otp_expires_at", String(expiresAt));
  loginUrl.searchParams.set("otp_email", signedInUser.email);
  loginUrl.searchParams.set("oauth_provider", "google");

  const response = NextResponse.redirect(loginUrl);
  clearGoogleOauthCookies(response);
  return response;
}
