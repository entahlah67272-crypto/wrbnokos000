import { randomBytes } from "crypto";
import { getConfiguredSiteUrl, isLikelyPreviewHostname, normalizeAbsoluteUrl, resolveSiteUrl } from "@/lib/site-url";

export const GOOGLE_OAUTH_STATE_COOKIE = "__kv_google_oauth_state";
export const GOOGLE_OAUTH_INTENT_COOKIE = "__kv_google_oauth_intent";
const OAUTH_COOKIE_MAX_AGE = 60 * 10;

export function normalizeGoogleIntent(value) {
  if (value === "register") {
    return "register";
  }

  if (value === "link") {
    return "link";
  }

  return "login";
}

export function getGoogleIntentPath(intent) {
  const normalizedIntent = normalizeGoogleIntent(intent);
  if (normalizedIntent === "register") {
    return "/register";
  }

  if (normalizedIntent === "link") {
    return "/profile";
  }

  return "/login";
}

export function createGoogleState() {
  return randomBytes(24).toString("hex");
}

function resolveRedirectUri(requestUrl) {
  const fallbackRedirectUri = new URL("/api/auth/google/callback", `${resolveSiteUrl(requestUrl)}/`).toString();
  const fromEnv = normalizeAbsoluteUrl(process.env.GOOGLE_REDIRECT_URI);
  if (!fromEnv) {
    return fallbackRedirectUri;
  }

  try {
    const redirectUrl = new URL(fromEnv);
    const configuredSiteUrl = new URL(getConfiguredSiteUrl());

    if (
      redirectUrl.pathname === "/api/auth/google/callback" &&
      redirectUrl.hostname !== configuredSiteUrl.hostname &&
      isLikelyPreviewHostname(redirectUrl.hostname) &&
      !isLikelyPreviewHostname(configuredSiteUrl.hostname)
    ) {
      return new URL("/api/auth/google/callback", `${configuredSiteUrl.toString()}/`).toString();
    }
  } catch {
    return fallbackRedirectUri;
  }

  return fromEnv;
}

export function getGoogleOAuthConfig(requestUrl) {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || "").trim();

  if (!clientId || !clientSecret) {
    return null;
  }

  return {
    clientId,
    clientSecret,
    redirectUri: resolveRedirectUri(requestUrl)
  };
}

export function buildGoogleAuthUrl({ clientId, redirectUri, state }) {
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("prompt", "select_account");
  authUrl.searchParams.set("include_granted_scopes", "true");
  return authUrl;
}

function getCookieBaseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/"
  };
}

export function setGoogleOauthCookies(response, { state, intent }) {
  const cookieBaseOptions = getCookieBaseOptions();
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, state, {
    ...cookieBaseOptions,
    maxAge: OAUTH_COOKIE_MAX_AGE
  });
  response.cookies.set(GOOGLE_OAUTH_INTENT_COOKIE, normalizeGoogleIntent(intent), {
    ...cookieBaseOptions,
    maxAge: OAUTH_COOKIE_MAX_AGE
  });
}

export function clearGoogleOauthCookies(response) {
  const cookieBaseOptions = getCookieBaseOptions();
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", {
    ...cookieBaseOptions,
    expires: new Date(0)
  });
  response.cookies.set(GOOGLE_OAUTH_INTENT_COOKIE, "", {
    ...cookieBaseOptions,
    expires: new Date(0)
  });
}
