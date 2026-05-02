import { randomBytes } from "crypto";
import { getConfiguredSiteUrl, isLikelyPreviewHostname, normalizeAbsoluteUrl, resolveSiteUrl } from "@/lib/site-url";

export const GITHUB_OAUTH_STATE_COOKIE = "__kv_github_oauth_state";
export const GITHUB_OAUTH_INTENT_COOKIE = "__kv_github_oauth_intent";
const OAUTH_COOKIE_MAX_AGE = 60 * 10;

export function normalizeGithubIntent(value) {
  if (value === "register") {
    return "register";
  }

  if (value === "link") {
    return "link";
  }

  return "login";
}

export function getGithubIntentPath(intent) {
  const normalizedIntent = normalizeGithubIntent(intent);
  if (normalizedIntent === "register") {
    return "/register";
  }

  if (normalizedIntent === "link") {
    return "/profile";
  }

  return "/login";
}

export function createGithubState() {
  return randomBytes(24).toString("hex");
}

function resolveRedirectUri(requestUrl) {
  const fallbackRedirectUri = new URL("/api/auth/github/callback", `${resolveSiteUrl(requestUrl)}/`).toString();
  const fromEnv = normalizeAbsoluteUrl(process.env.GITHUB_REDIRECT_URI);
  if (!fromEnv) {
    return fallbackRedirectUri;
  }

  try {
    const redirectUrl = new URL(fromEnv);
    const configuredSiteUrl = new URL(getConfiguredSiteUrl());

    if (
      redirectUrl.pathname === "/api/auth/github/callback" &&
      redirectUrl.hostname !== configuredSiteUrl.hostname &&
      isLikelyPreviewHostname(redirectUrl.hostname) &&
      !isLikelyPreviewHostname(configuredSiteUrl.hostname)
    ) {
      return new URL("/api/auth/github/callback", `${configuredSiteUrl.toString()}/`).toString();
    }
  } catch {
    return fallbackRedirectUri;
  }

  return fromEnv;
}

export function getGithubOAuthConfig(requestUrl) {
  const clientId = String(process.env.GITHUB_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GITHUB_CLIENT_SECRET || "").trim();

  if (!clientId || !clientSecret) {
    return null;
  }

  return {
    clientId,
    clientSecret,
    redirectUri: resolveRedirectUri(requestUrl)
  };
}

export function buildGithubAuthUrl({ clientId, redirectUri, state }) {
  const authUrl = new URL("https://github.com/login/oauth/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", "read:user user:email");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("allow_signup", "true");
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

export function setGithubOauthCookies(response, { state, intent }) {
  const cookieBaseOptions = getCookieBaseOptions();
  response.cookies.set(GITHUB_OAUTH_STATE_COOKIE, state, {
    ...cookieBaseOptions,
    maxAge: OAUTH_COOKIE_MAX_AGE
  });
  response.cookies.set(GITHUB_OAUTH_INTENT_COOKIE, normalizeGithubIntent(intent), {
    ...cookieBaseOptions,
    maxAge: OAUTH_COOKIE_MAX_AGE
  });
}

export function clearGithubOauthCookies(response) {
  const cookieBaseOptions = getCookieBaseOptions();
  response.cookies.set(GITHUB_OAUTH_STATE_COOKIE, "", {
    ...cookieBaseOptions,
    expires: new Date(0)
  });
  response.cookies.set(GITHUB_OAUTH_INTENT_COOKIE, "", {
    ...cookieBaseOptions,
    expires: new Date(0)
  });
}
