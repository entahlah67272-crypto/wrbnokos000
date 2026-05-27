export const TURNSTILE_ACTION = "entry_security";
export const TURNSTILE_API_PATH = "/api/security/turnstile";
export const TURNSTILE_COOKIE_NAME = "aryashop_turnstile_verified";
export const TURNSTILE_VERIFY_PATH = "/security-verification";

export function normalizeTurnstileNextPath(value) {
  const normalized = String(value || "/").trim() || "/";
  if (!normalized.startsWith("/") || normalized.startsWith("//")) {
    return "/";
  }

  if (normalized === TURNSTILE_VERIFY_PATH || normalized.startsWith(`${TURNSTILE_VERIFY_PATH}?`)) {
    return "/";
  }

  return normalized;
}
