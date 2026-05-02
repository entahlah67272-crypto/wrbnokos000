const SUPPORTED_AUTH_PROVIDERS = new Set(["credentials", "google", "telegram", "github", "fingerprint"]);
const REMEMBERED_LOGIN_COOKIE_VERSION = 1;
const MAX_COOKIE_VALUE_LENGTH = 2048;
const MAX_IDENTIFIER_LENGTH = 160;
const MAX_NAME_LENGTH = 80;

export const REMEMBERED_LOGIN_COOKIE_NAME = "virtual_number_last_login";
export const REMEMBERED_LOGIN_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 90;

function normalizeText(value, maxLength = 160) {
  return String(value || "")
    .trim()
    .slice(0, maxLength);
}

function normalizeIsoDate(value) {
  const normalized = String(value || "").trim();
  if (!normalized) {
    return "";
  }

  const parsed = new Date(normalized);
  if (!Number.isFinite(parsed.getTime())) {
    return "";
  }

  return parsed.toISOString();
}

function parseJsonSafely(rawValue) {
  try {
    return JSON.parse(rawValue);
  } catch {
    return null;
  }
}

export function normalizeRememberedLoginProvider(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "fingerprint" || normalized === "biometric" || normalized === "passkey") {
    return "fingerprint";
  }
  return SUPPORTED_AUTH_PROVIDERS.has(normalized) ? normalized : "";
}

export function createRememberedLoginPayload(payload) {
  const provider = normalizeRememberedLoginProvider(payload?.provider);
  if (!provider) {
    return null;
  }

  return {
    v: REMEMBERED_LOGIN_COOKIE_VERSION,
    provider,
    identifier: normalizeText(payload?.identifier, MAX_IDENTIFIER_LENGTH),
    name: normalizeText(payload?.name, MAX_NAME_LENGTH),
    savedAt: normalizeIsoDate(payload?.savedAt) || new Date().toISOString()
  };
}

export function encodeRememberedLoginPayload(payload) {
  const normalizedPayload = createRememberedLoginPayload(payload);
  if (!normalizedPayload) {
    return "";
  }

  try {
    return encodeURIComponent(JSON.stringify(normalizedPayload));
  } catch {
    return "";
  }
}

export function parseRememberedLoginCookieValue(rawValue) {
  const normalizedRawValue = String(rawValue || "").trim();
  if (!normalizedRawValue || normalizedRawValue.length > MAX_COOKIE_VALUE_LENGTH) {
    return null;
  }

  const decodedValue = (() => {
    try {
      return decodeURIComponent(normalizedRawValue);
    } catch {
      return normalizedRawValue;
    }
  })();

  const parsed = parseJsonSafely(decodedValue);
  if (!parsed || typeof parsed !== "object") {
    return null;
  }

  const provider = normalizeRememberedLoginProvider(parsed.provider);
  if (!provider) {
    return null;
  }

  return {
    provider,
    identifier: normalizeText(parsed.identifier, MAX_IDENTIFIER_LENGTH),
    name: normalizeText(parsed.name, MAX_NAME_LENGTH),
    savedAt: normalizeIsoDate(parsed.savedAt)
  };
}
