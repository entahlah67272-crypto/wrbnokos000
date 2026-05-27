import { TURNSTILE_ACTION } from "@/lib/turnstile-shared";

export {
  TURNSTILE_ACTION,
  TURNSTILE_API_PATH,
  TURNSTILE_COOKIE_NAME,
  TURNSTILE_VERIFY_PATH,
  normalizeTurnstileNextPath
} from "@/lib/turnstile-shared";

const DEFAULT_COOKIE_MAX_AGE_SECONDS = 5 * 60;
const MAX_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function readEnv(name) {
  return String(process.env[name] || "").trim();
}

function isDisabledEnv(value) {
  return ["0", "false", "off", "no", "disabled"].includes(String(value || "").trim().toLowerCase());
}

function isPlaceholderEnvValue(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) {
    return true;
  }

  return (
    normalized === "change-me" ||
    normalized === "changeme" ||
    normalized === "your-turnstile-site-key" ||
    normalized === "your-turnstile-secret-key" ||
    normalized.startsWith("your-")
  );
}

function getCryptoApi() {
  if (globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }

  throw new Error("Web Crypto API is unavailable.");
}

function hexFromArrayBuffer(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(left, right) {
  const a = String(left || "");
  const b = String(right || "");
  if (a.length !== b.length) {
    return false;
  }

  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }

  return mismatch === 0;
}

async function hmacHex(secret, value) {
  const encoder = new TextEncoder();
  const cryptoApi = getCryptoApi();
  const key = await cryptoApi.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );
  const signature = await cryptoApi.subtle.sign("HMAC", key, encoder.encode(value));
  return hexFromArrayBuffer(signature);
}

export function getTurnstileSiteKey() {
  return readEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY");
}

export function getTurnstileSecretKey() {
  return readEnv("TURNSTILE_SECRET_KEY");
}

export function getTurnstileCookieMaxAgeSeconds() {
  const configured = Number.parseInt(readEnv("TURNSTILE_COOKIE_MAX_AGE_SECONDS"), 10);
  if (!Number.isFinite(configured) || configured <= 0) {
    return DEFAULT_COOKIE_MAX_AGE_SECONDS;
  }

  return Math.min(configured, MAX_COOKIE_MAX_AGE_SECONDS);
}

export function getTurnstileCookieSecret() {
  const configured = readEnv("TURNSTILE_COOKIE_SECRET");
  if (!isPlaceholderEnvValue(configured)) {
    return configured;
  }

  const sessionSecret = readEnv("SESSION_COOKIE_SECRET");
  if (!isPlaceholderEnvValue(sessionSecret)) {
    return sessionSecret;
  }

  const authSecret = readEnv("AUTH_SECRET") || readEnv("NEXTAUTH_SECRET");
  if (!isPlaceholderEnvValue(authSecret)) {
    return authSecret;
  }

  const turnstileSecret = getTurnstileSecretKey();
  return isPlaceholderEnvValue(turnstileSecret) ? "" : turnstileSecret;
}

export function isTurnstileEnabled() {
  const envValue = readEnv("TURNSTILE_ENABLED").toLowerCase();

  // Explicitly enabled
  if (["1", "true", "on", "yes"].includes(envValue)) {
    return true;
  }

  // Explicitly disabled
  if (["0", "false", "off", "no", "disabled"].includes(envValue)) {
    return false;
  }

  // Default: check if keys are configured and not placeholders
  const siteKey = getTurnstileSiteKey();
  const secretKey = getTurnstileSecretKey();

  return (
    siteKey.length > 0 &&
    !isPlaceholderEnvValue(siteKey) &&
    secretKey.length > 0 &&
    !isPlaceholderEnvValue(secretKey)
  );
}

export function buildTurnstileFingerprint(userAgent) {
  return String(userAgent || "unknown").slice(0, 512).toLowerCase();
}

export async function createTurnstileAccessCookieValue({ userAgent, maxAgeSeconds } = {}) {
  const secret = getTurnstileCookieSecret();
  if (!secret) {
    throw new Error("TURNSTILE_COOKIE_SECRET is not configured.");
  }

  const ttlSeconds = maxAgeSeconds || getTurnstileCookieMaxAgeSeconds();
  const expiresAt = Date.now() + ttlSeconds * 1000;
  const fingerprint = buildTurnstileFingerprint(userAgent);
  const signature = await hmacHex(secret, `${expiresAt}.${fingerprint}`);
  return `${expiresAt}.${signature}`;
}

export async function verifyTurnstileAccessCookie({ cookieValue, userAgent } = {}) {
  const rawValue = String(cookieValue || "").trim();
  const [expiresAtRaw, signature] = rawValue.split(".");
  const expiresAt = Number.parseInt(expiresAtRaw, 10);

  if (!expiresAt || !signature || Date.now() > expiresAt) {
    return {
      ok: false,
      reason: "expired"
    };
  }

  const secret = getTurnstileCookieSecret();
  if (!secret) {
    return {
      ok: false,
      reason: "missing-cookie-secret"
    };
  }

  const fingerprint = buildTurnstileFingerprint(userAgent);
  const expectedSignature = await hmacHex(secret, `${expiresAt}.${fingerprint}`);

  return {
    ok: safeEqual(signature, expectedSignature),
    reason: safeEqual(signature, expectedSignature) ? "valid" : "signature-mismatch"
  };
}

export async function verifyTurnstileToken(token, remoteIp) {
  const responseToken = String(token || "").trim();
  const secret = getTurnstileSecretKey();

  if (!isTurnstileEnabled() || !secret) {
    return {
      success: false,
      message: "Turnstile belum dikonfigurasi."
    };
  }

  if (!responseToken || responseToken.length > 2048) {
    return {
      success: false,
      message: "Token verifikasi tidak valid."
    };
  }

  try {
    const payload = {
      secret,
      response: responseToken
    };

    if (remoteIp) {
      payload.remoteip = remoteIp;
    }

    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000)
    });
    const data = await response.json();

    if (!response.ok || !data?.success) {
      return {
        success: false,
        message: "Verifikasi keamanan gagal. Silakan coba lagi.",
        errors: data?.["error-codes"] || []
      };
    }

    if (data.action && data.action !== TURNSTILE_ACTION) {
      return {
        success: false,
        message: "Aksi verifikasi tidak sesuai.",
        errors: ["action-mismatch"]
      };
    }

    return {
      success: true,
      challengeTs: data.challenge_ts,
      hostname: data.hostname,
      action: data.action
    };
  } catch (error) {
    return {
      success: false,
      message: "Verifikasi keamanan sedang tidak bisa diproses. Coba lagi sebentar.",
      errors: [error?.message || "turnstile-request-failed"]
    };
  }
}
