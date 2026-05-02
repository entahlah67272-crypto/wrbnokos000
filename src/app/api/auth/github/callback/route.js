import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { updateDb } from "@/lib/db";
import { createOtpSession, sendOtpViaEmail, sendOtpViaTelegram } from "@/lib/otp-auth";
import {
  clearGithubOauthCookies,
  GITHUB_OAUTH_INTENT_COOKIE,
  GITHUB_OAUTH_STATE_COOKIE,
  getGithubIntentPath,
  getGithubOAuthConfig,
  normalizeGithubIntent
} from "@/lib/github-auth";
import { getEmailLanguageFromRequest, resolveEmailLanguage } from "@/lib/email";
import { generateId } from "@/lib/security";
import { getRequestMetadata } from "@/lib/request-metadata";
import { createUniqueReferralCode } from "@/lib/referral";
import { resolveSiteUrl } from "@/lib/site-url";

async function fetchGithubTokens({ code, clientId, clientSecret, redirectUri }) {
  try {
    const payload = {
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri
    };

    const response = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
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

async function fetchGithubUser(accessToken) {
  try {
    const response = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": process.env.NEXT_PUBLIC_SITE_NAME || "ARYANOKOS",
        "X-GitHub-Api-Version": "2022-11-28"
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

async function fetchGithubEmails(accessToken) {
  try {
    const response = await fetch("https://api.github.com/user/emails", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": process.env.NEXT_PUBLIC_SITE_NAME || "ARYANOKOS",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      cache: "no-store"
    });

    const data = await response.json().catch(() => []);
    if (!response.ok || !Array.isArray(data)) {
      return [];
    }

    return data;
  } catch {
    return [];
  }
}

function resolveGithubEmail(profile, emails) {
  const fromProfile = String(profile?.email || "")
    .trim()
    .toLowerCase();
  if (fromProfile) {
    return fromProfile;
  }

  const preferredEmail =
    emails.find((item) => item?.primary && item?.verified)?.email ||
    emails.find((item) => item?.verified)?.email ||
    emails.find((item) => item?.primary)?.email ||
    emails[0]?.email ||
    "";

  return String(preferredEmail || "")
    .trim()
    .toLowerCase();
}

function buildErrorRedirect(request, intent, errorCode) {
  const baseUrl = resolveSiteUrl(request.url);
  const url = new URL(getGithubIntentPath(intent), baseUrl);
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
  const intent = normalizeGithubIntent(cookieStore.get(GITHUB_OAUTH_INTENT_COOKIE)?.value);
  const stateFromCookie = cookieStore.get(GITHUB_OAUTH_STATE_COOKIE)?.value;

  function redirectWithError(errorCode) {
    console.warn("[GITHUB-OAUTH] Redirecting with error:", errorCode, "Intent:", intent);
    const response = NextResponse.redirect(buildErrorRedirect(request, intent, errorCode));
    clearGithubOauthCookies(response);
    return response;
  }

  console.log("[GITHUB-OAUTH] Starting callback processing. Intent:", intent);

  const config = getGithubOAuthConfig(request.url);
  if (!config) {
    return redirectWithError("github_config");
  }

  const providerError = url.searchParams.get("error");
  if (providerError) {
    return redirectWithError(providerError === "access_denied" ? "github_denied" : "github_failed");
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !stateFromCookie || stateFromCookie !== state) {
    return redirectWithError("github_state");
  }

  const tokenData = await fetchGithubTokens({
    code,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: config.redirectUri
  });
  if (!tokenData) {
    return redirectWithError("github_token");
  }

  const githubUser = await fetchGithubUser(tokenData.access_token);
  if (!githubUser) {
    return redirectWithError("github_userinfo");
  }

  console.log("[GITHUB-OAUTH] User info fetched for:", githubUser.login);

  const githubEmails = await fetchGithubEmails(tokenData.access_token);
  const githubId = String(githubUser.id || "").trim();
  const githubUsername = String(githubUser.login || "").trim();
  const githubEmail = resolveGithubEmail(githubUser, githubEmails);
  const githubAvatarUrl = String(githubUser.avatar_url || "").trim();
  const nameFromGithub = String(githubUser.name || "").trim();
  const fallbackName = githubUsername || (githubEmail.includes("@") ? githubEmail.split("@")[0] : "GitHub User");
  const name = nameFromGithub || fallbackName;

  if (!githubId) {
    return redirectWithError("github_userinfo");
  }

  if (intent === "link") {
    const auth = await getAuthContext(cookieStore);
    if (auth.isSuspended) {
      return redirectWithError("github_suspended");
    }

    if (!auth.userRecord) {
      const response = NextResponse.redirect(new URL("/login?oauth_error=github_link_session", resolveSiteUrl(request.url)));
      clearGithubOauthCookies(response);
      return response;
    }

    const linkedResult = await updateDb((db) => {
      const currentUser = db.users.find((item) => item.id === auth.userRecord.id);
      if (!currentUser) {
        return { error: "github_link_session" };
      }

      if (String(currentUser.status || "").toLowerCase() === "suspended") {
        return { error: "github_suspended" };
      }

      const githubOwner = db.users.find((item) => item.githubId === githubId && item.id !== currentUser.id);
      if (githubOwner) {
        return { error: "github_conflict" };
      }

      if (githubEmail) {
        const emailOwner = db.users.find((item) => item.email === githubEmail && item.id !== currentUser.id);
        if (emailOwner) {
          return { error: "github_email_conflict" };
        }
      }

      currentUser.githubId = githubId;
      currentUser.githubUsername = githubUsername;
      currentUser.githubEmail = githubEmail;
      currentUser.authProvider = currentUser.authProvider || "local";
      currentUser.language = resolveEmailLanguage(requestLanguage, currentUser.language, db.siteSettings?.language);

      if (!currentUser.email && githubEmail) {
        currentUser.email = githubEmail;
      }

      if (!currentUser.name && name) {
        currentUser.name = name;
      }

      if (!currentUser.avatarUrl && githubAvatarUrl) {
        currentUser.avatarUrl = githubAvatarUrl;
      }

      currentUser.updatedAt = new Date().toISOString();
      return { user: currentUser };
    });

    if (!linkedResult?.user) {
      return redirectWithError(linkedResult?.error || "github_failed");
    }

    const response = NextResponse.redirect(buildProfileRedirect(request, "account_linked", "github"));
    clearGithubOauthCookies(response);
    return response;
  }

  const result = await updateDb((db) => {
    let existing = db.users.find((user) => user.githubId === githubId);

    if (!existing && githubEmail) {
      existing = db.users.find((user) => user.email === githubEmail);
    }

    if (existing) {
      if (String(existing.status || "").toLowerCase() === "suspended") {
        return { error: "suspended" };
      }

      existing.githubId = existing.githubId || githubId;
      existing.githubUsername = githubUsername || existing.githubUsername || "";
      existing.githubEmail = githubEmail || existing.githubEmail || "";
      existing.authProvider = existing.authProvider || "local";
      existing.language = resolveEmailLanguage(requestLanguage, existing.language, db.siteSettings?.language);

      if (!existing.email && githubEmail) {
        existing.email = githubEmail;
      }

      if (!existing.name && name) {
        existing.name = name;
      }

      if (!existing.avatarUrl && githubAvatarUrl) {
        existing.avatarUrl = githubAvatarUrl;
      }

      existing.updatedAt = new Date().toISOString();
      return { user: existing };
    }

    const user = {
      id: generateId("usr"),
      name,
      email: githubEmail,
      passwordHash: "",
      passwordSalt: "",
      role: "user",
      status: "active",
      emailVerified: true,
      balance: 0,
      language: resolveEmailLanguage(requestLanguage, db.siteSettings?.language),
      avatarUrl: githubAvatarUrl || "",
      githubId,
      githubUsername,
      githubEmail,
      authProvider: "github",
      referralCode: "",
      createdAt: new Date().toISOString()
    };
    user.referralCode = createUniqueReferralCode(user, db.users);

    console.log("[GITHUB-OAUTH] Registering new user via GitHub:", user.githubUsername);
    db.users.push(user);
    return { user };
  });

  if (!result?.user && result?.error !== "suspended") {
    console.warn("[GITHUB-OAUTH] Process failed:", result?.error);
  }

  if (!result?.user) {
    return redirectWithError(result?.error || "github_failed");
  }

  const requestMetadata = getRequestMetadata(request);
  const signedInUser = result.user;

  const language = resolveEmailLanguage(requestLanguage, signedInUser.language);

  const deliveryMethod = signedInUser.email ? "email" : "telegram";
  const { sessionId, otp: generatedOtp, expiresAt } = await createOtpSession(
    {
      id: signedInUser.id,
      email: signedInUser.email,
      name: signedInUser.name,
      avatarUrl: signedInUser.avatarUrl,
      language,
      githubId: signedInUser.githubId,
      telegramId: signedInUser.telegramId
    },
    "github",
    deliveryMethod
  );

  let otpSendResult;
  if (deliveryMethod === "telegram" && signedInUser.telegramId) {
    otpSendResult = await sendOtpViaTelegram(signedInUser.telegramId, generatedOtp, language, requestMetadata);
  } else {
    otpSendResult = await sendOtpViaEmail(signedInUser.email, generatedOtp, language, requestMetadata);
  }

  if (!otpSendResult?.success) {
    console.error(`[GITHUB-OAUTH] Failed to send OTP via ${deliveryMethod}:`, otpSendResult?.message || "Unknown error");
    return redirectWithError(`github_otp_${deliveryMethod}`);
  }

  const loginUrl = new URL("/login", resolveSiteUrl(request.url));
  loginUrl.searchParams.set("otp_session", sessionId);
  loginUrl.searchParams.set("otp_expires_at", String(expiresAt));
  loginUrl.searchParams.set("otp_email", signedInUser.email);
  loginUrl.searchParams.set("oauth_provider", "github");

  const response = NextResponse.redirect(loginUrl);
  clearGithubOauthCookies(response);
  return response;
}
