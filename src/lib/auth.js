import { cookies } from "next/headers";
import crypto from "crypto";
import { readDb, updateDb } from "@/lib/db";
import { canVerifyPasswordHash, generateToken } from "@/lib/security";
import { normalizeLanguage } from "@/lib/site-settings";
import { CSRF_COOKIE_NAME } from "@/lib/csrf-config";
import {
  createRememberedLoginPayload,
  encodeRememberedLoginPayload,
  normalizeRememberedLoginProvider,
  REMEMBERED_LOGIN_COOKIE_MAX_AGE_SECONDS,
  REMEMBERED_LOGIN_COOKIE_NAME
} from "@/lib/remembered-login";

export const SESSION_COOKIE_NAME = "virtual_number_session";
const SESSION_DURATION_MINUTES_DEFAULT = 600; // 10 hours fallback

function getSessionDurationMinutes() {
  const configured = Number.parseInt((process.env.SESSION_DURATION_MINUTES || "").trim(), 10);
  if (Number.isFinite(configured) && configured > 0) {
    return configured;
  }
  return SESSION_DURATION_MINUTES_DEFAULT;
}
const SESSION_COOKIE_VERSION = "v1";
const SESSION_COOKIE_LEGACY_REGEX = /^[a-f0-9]{96}$/i;
const SESSION_COOKIE_FALLBACK_SECRET = "replace-this-with-session-cookie-secret";

let cachedSessionCookieKey = null;

function generateCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function resolveCsrfToken(value) {
  const normalized = String(value || "").trim();
  if (normalized.length < 32) {
    return "";
  }

  return normalized;
}

function toBase64Url(buffer) {
  return Buffer.from(buffer)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const normalized = String(value || "")
    .replaceAll("-", "+")
    .replaceAll("_", "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${padding}`, "base64");
}

function getSessionCookieSecret() {
  const secret =
    process.env.SESSION_COOKIE_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim();

  if (secret) {
    return secret;
  }

  // SECURITY: Refuse to run in production without a real secret.
  // Using a known fallback string allows an attacker with source code access to forge sessions.
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "[Auth] FATAL: SESSION_COOKIE_SECRET (atau AUTH_SECRET/NEXTAUTH_SECRET) wajib diatur di environment production. " +
      "Tanpa secret ini, session token tidak aman."
    );
  }

  // Development-only fallback — insecure but functional for local testing.
  return SESSION_COOKIE_FALLBACK_SECRET;
}

function getSessionCookieKey() {
  if (!cachedSessionCookieKey) {
    cachedSessionCookieKey = crypto.createHash("sha256").update(getSessionCookieSecret()).digest();
  }

  return cachedSessionCookieKey;
}

function encryptSessionToken(token, expiresAt) {
  const payload = JSON.stringify({
    token: String(token || ""),
    expiresAt: expiresAt instanceof Date ? expiresAt.toISOString() : String(expiresAt || "")
  });

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getSessionCookieKey(), iv);
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${SESSION_COOKIE_VERSION}.${toBase64Url(iv)}.${toBase64Url(encrypted)}.${toBase64Url(authTag)}`;
}

export function resolveSessionTokenFromCookieValue(cookieValue) {
  const normalizedValue = String(cookieValue || "").trim();
  if (!normalizedValue) {
    return null;
  }

  if (SESSION_COOKIE_LEGACY_REGEX.test(normalizedValue)) {
    return normalizedValue;
  }

  const parts = normalizedValue.split(".");
  if (parts.length !== 4 || parts[0] !== SESSION_COOKIE_VERSION) {
    return null;
  }

  try {
    const [, encodedIv, encodedEncrypted, encodedAuthTag] = parts;
    const iv = fromBase64Url(encodedIv);
    const encrypted = fromBase64Url(encodedEncrypted);
    const authTag = fromBase64Url(encodedAuthTag);

    if (iv.length !== 12 || authTag.length !== 16 || encrypted.length === 0) {
      return null;
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", getSessionCookieKey(), iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const payload = JSON.parse(decrypted);
    const token = String(payload?.token || "").trim();

    if (!token) {
      return null;
    }

    return token;
  } catch {
    return null;
  }
}

function sessionIsValid(session) {
  try {
    if (!session?.expiresAt) {
      return false;
    }

    const expiresAt = new Date(session.expiresAt).getTime();
    if (!Number.isFinite(expiresAt)) {
      return false;
    }
    
    return expiresAt > Date.now();
  } catch {
    // If any error occurs during validation, consider session invalid
    return false;
  }
}

function isLocalHostname(hostname) {
  const normalized = String(hostname || "").trim().toLowerCase();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}

function hasCredentialsAuth(user) {
  return Boolean(
    String(user?.email || "").trim() &&
      canVerifyPasswordHash(user?.passwordHash, user?.passwordSalt)
  );
}

function hasFingerprintAuth(user) {
  return Array.isArray(user?.webauthnCredentials) && user.webauthnCredentials.length > 0;
}


export function normalizeAuthProvider(value) {
  return normalizeRememberedLoginProvider(value);
}

function getProviderIdentifier(user, provider) {
  if (provider === "credentials") {
    return String(user?.email || "").trim().toLowerCase();
  }

  if (provider === "google") {
    return String(user?.googleEmail || user?.email || "").trim().toLowerCase();
  }

  if (provider === "telegram") {
    const username = String(user?.telegramUsername || "").trim().replace(/^@+/, "");
    if (username) {
      return `@${username}`;
    }

    const telegramId = String(user?.telegramId || "").trim();
    return telegramId ? `ID ${telegramId}` : "";
  }

  if (provider === "github") {
    const username = String(user?.githubUsername || "").trim().replace(/^@+/, "");
    if (username) {
      return `@${username}`;
    }

    return String(user?.githubEmail || "").trim().toLowerCase();
  }

  if (provider === "fingerprint") {
    return String(user?.email || "").trim().toLowerCase() || "Biometric";
  }

  return "";
}


function resolveRememberedLoginProvider(user, provider) {
  const normalizedProvider = normalizeAuthProvider(provider);
  if (normalizedProvider) {
    return normalizedProvider;
  }

  const enabledProviders = getEnabledAuthProviders(user);
  if (enabledProviders.length === 1) {
    return enabledProviders[0];
  }

  const userAuthProvider = normalizeAuthProvider(user?.authProvider);
  if (userAuthProvider) {
    return userAuthProvider;
  }

  if (enabledProviders.includes("credentials")) {
    return "credentials";
  }

  return enabledProviders[0] || "";
}

export function setRememberedLoginCookie(response, payload) {
  const cookieValue = encodeRememberedLoginPayload(payload);
  if (!cookieValue) {
    return;
  }

  response.cookies.set(REMEMBERED_LOGIN_COOKIE_NAME, cookieValue, {
    // SECURITY: httpOnly: true prevents XSS-based cookie theft.
    // The remembered-login data (provider/identifier) is read server-side only.
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: REMEMBERED_LOGIN_COOKIE_MAX_AGE_SECONDS,
    path: "/"
  });
}

export function rememberLastLoginMethod(response, user, provider) {
  if (!response || !user) {
    return;
  }

  const rememberedProvider = resolveRememberedLoginProvider(user, provider);
  if (!rememberedProvider) {
    return;
  }

  const payload = createRememberedLoginPayload({
    provider: rememberedProvider,
    identifier: getProviderIdentifier(user, rememberedProvider),
    name: user?.name
  });

  if (!payload) {
    return;
  }

  setRememberedLoginCookie(response, payload);
}

export function getEnabledAuthProviders(user) {
  const providers = [];

  if (hasCredentialsAuth(user)) {
    providers.push("credentials");
  }

  if (String(user?.googleId || "").trim()) {
    providers.push("google");
  }

  if (String(user?.telegramId || "").trim()) {
    providers.push("telegram");
  }

  if (String(user?.githubId || "").trim()) {
    providers.push("github");
  }

  if (hasFingerprintAuth(user)) {
    providers.push("fingerprint");
  }

  return providers;
}


export function canDisconnectProvider(user, provider) {
  const normalizedProvider = normalizeAuthProvider(provider);
  if (!normalizedProvider || normalizedProvider === "credentials") {
    return false;
  }

  const enabledProviders = getEnabledAuthProviders(user);
  if (!enabledProviders.includes(normalizedProvider)) {
    return false;
  }

  return enabledProviders.filter((item) => item !== normalizedProvider).length > 0;
}

export function getConnectedAccounts(user) {
  const credentialsConnected = hasCredentialsAuth(user);
  const googleConnected = Boolean(String(user?.googleId || "").trim());
  const telegramConnected = Boolean(String(user?.telegramId || "").trim());
  const githubConnected = Boolean(String(user?.githubId || "").trim());

  return {
    credentials: {
      provider: "credentials",
      label: "Email & Password",
      connected: credentialsConnected,
      identifier: getProviderIdentifier(user, "credentials"),
      disconnectable: false
    },
    google: {
      provider: "google",
      label: "Google",
      connected: googleConnected,
      identifier: getProviderIdentifier(user, "google"),
      disconnectable: googleConnected && canDisconnectProvider(user, "google")
    },
    telegram: {
      provider: "telegram",
      label: "Telegram",
      connected: telegramConnected,
      identifier: getProviderIdentifier(user, "telegram"),
      disconnectable: telegramConnected && canDisconnectProvider(user, "telegram")
    },
    github: {
      provider: "github",
      label: "GitHub",
      connected: githubConnected,
      identifier: getProviderIdentifier(user, "github"),
      disconnectable: githubConnected && canDisconnectProvider(user, "github")
    },
    fingerprint: {
      provider: "fingerprint",
      label: "Fingerprint",
      connected: hasFingerprintAuth(user),
      identifier: getProviderIdentifier(user, "fingerprint"),
      disconnectable: hasFingerprintAuth(user) && canDisconnectProvider(user, "fingerprint")
    }
  };
}


export function sanitizeUser(user) {
  const status = String(user.status || "").toLowerCase() === "suspended" ? "suspended" : "active";
  const rawAvatarUrl = String(user.avatarUrl || "").trim();
  let avatarUrl = rawAvatarUrl;

  if (avatarUrl.startsWith("//")) {
    avatarUrl = `https:${avatarUrl}`;
  } else if (avatarUrl.startsWith("http://") || avatarUrl.startsWith("https://")) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (siteUrl) {
      try {
        const parsedAvatar = new URL(avatarUrl);
        if (parsedAvatar.protocol === "http:" && !isLocalHostname(parsedAvatar.hostname)) {
          parsedAvatar.protocol = "https:";
          avatarUrl = parsedAvatar.toString();
        }
        const parsedSite = new URL(siteUrl);
        if (
          parsedAvatar.origin === parsedSite.origin &&
          (parsedAvatar.pathname.startsWith("/uploads/") || parsedAvatar.pathname.startsWith("/profile/"))
        ) {
          avatarUrl = `${parsedAvatar.pathname}${parsedAvatar.search}${parsedAvatar.hash}`;
        }
      } catch {
        // Keep original absolute URL if parsing fails.
      }
    }
  } else if (avatarUrl && !avatarUrl.startsWith("/")) {
    avatarUrl = `/${avatarUrl}`;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status,
    language: normalizeLanguage(user.language),
    balance: Number(user.balance) || 0,
    referralCode: String(user.referralCode || ""),
    referredBy: String(user.referredBy || ""),
    referredByCode: String(user.referredByCode || ""),
    referralStats: {
      totalRewards: Math.max(0, Math.floor(Number(user.referralStats?.totalRewards) || 0)),
      totalBonus: Math.max(0, Math.floor(Number(user.referralStats?.totalBonus) || 0)),
      lastRewardAt: user.referralStats?.lastRewardAt || ""
    },
    avatarUrl,
    connectedAccounts: getConnectedAccounts(user),
    webauthnCredentials: (Array.isArray(user.webauthnCredentials) ? user.webauthnCredentials : []).map(c => ({
      credentialID: c.credentialID,
      createdAt: c.createdAt,
      transports: c.transports
    })),
    emailVerified: user.role === "admin" ? true : Boolean(user.emailVerified),
    whatsapp: user.whatsapp ? String(user.whatsapp) : "",
    createdAt: user.createdAt,
    suspendedAt: status === "suspended" ? user.suspendedAt || null : null
  };
}

export async function createSession(userId, metadata = {}) {
  const token = generateToken();
  const expiresAt = new Date();
  expiresAt.setMinutes(expiresAt.getMinutes() + getSessionDurationMinutes());
  const provider = normalizeAuthProvider(metadata.provider) || "credentials";

  await updateDb((db) => {
    db.sessions.push({
      token,
      userId,
      provider,
      createdAt: new Date().toISOString(),
      expiresAt: expiresAt.toISOString()
    });

    // Log login history
    const historyEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId,
      ip: metadata.ip || "unknown",
      userAgent: metadata.userAgent || "unknown",
      provider,
      timestamp: new Date().toISOString()
    };
    
    if (!Array.isArray(db.loginHistory)) {
        db.loginHistory = [];
    }
    
    db.loginHistory.unshift(historyEntry);
    
    // Keep only last 10,000 logs for performance
    // This allows years of login history to be preserved
    if (db.loginHistory.length > 10000) {
        db.loginHistory = db.loginHistory.slice(0, 10000);
    }
  });

  return { token, expiresAt };
}

export async function deleteSession(token) {
  if (!token) {
    return;
  }

  await updateDb((db) => {
    db.sessions = db.sessions.filter((session) => session.token !== token);
  });
}

export async function updateSessionExpiration(token) {
  if (!token) return null;

  const newExpiresAt = new Date();
  newExpiresAt.setMinutes(newExpiresAt.getMinutes() + getSessionDurationMinutes());

  await updateDb((db) => {
    if (!Array.isArray(db.sessions)) return;
    const session = db.sessions.find((s) => s && s.token === token);
    if (session) {
      session.expiresAt = newExpiresAt.toISOString();
    }
  });

  return newExpiresAt;
}

export function setSessionCookie(response, token, expiresAt, csrfToken = "") {
  const encryptedToken = encryptSessionToken(token, expiresAt);
  const resolvedCsrfToken = resolveCsrfToken(csrfToken) || generateCsrfToken();

  response.cookies.set(SESSION_COOKIE_NAME, encryptedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/"
  });

  response.cookies.set(CSRF_COOKIE_NAME, resolvedCsrfToken, {
    httpOnly: false,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/"
  });
}

export function clearSessionCookie(response) {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    expires: new Date(0),
    path: "/"
  });

  response.cookies.set(CSRF_COOKIE_NAME, "", {
    httpOnly: false,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    expires: new Date(0),
    path: "/"
  });
}

export async function getAuthContext(cookieStore) {
  try {
    const resolvedCookieStore = cookieStore ? await cookieStore : await cookies();
    const rawCookieValue = resolvedCookieStore?.get?.(SESSION_COOKIE_NAME)?.value;
    const token = resolveSessionTokenFromCookieValue(rawCookieValue);
    if (!token) {
      return {
        token: null,
        session: null,
        user: null,
        userRecord: null
      };
    }

    const db = await readDb();
    if (!Array.isArray(db.sessions)) {
      return {
        token: null,
        session: null,
        user: null,
        userRecord: null
      };
    }

    const session = db.sessions.find((item) => {
      try {
        return item && item.token === token && sessionIsValid(item);
      } catch {
        return false;
      }
    });

    if (!session) {
      return {
        token,
        session: null,
        user: null,
        userRecord: null
      };
    }

    if (!Array.isArray(db.users)) {
      return {
        token,
        session,
        user: null,
        userRecord: null
      };
    }

    const userRecord = db.users.find((item) => item && item.id === session.userId);
    if (!userRecord) {
      return {
        token,
        session,
        user: null,
        userRecord: null
      };
    }

    const isSuspended = String(userRecord.status || "").toLowerCase() === "suspended";

    return {
      token,
      session,
      userRecord,
      isSuspended,
      user: isSuspended ? null : sanitizeUser(userRecord)
    };
  } catch (error) {
    // Log error for debugging but don't crash
    console.error("Error in getAuthContext:", error);
    return {
      token: null,
      session: null,
      user: null,
      userRecord: null
    };
  }
}

export async function getCurrentUser(cookieStore) {
  const auth = await getAuthContext(cookieStore);
  return auth.user;
}
