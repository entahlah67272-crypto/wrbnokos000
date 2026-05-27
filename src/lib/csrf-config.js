export const CSRF_COOKIE_NAME = "aryashop_csrf_token";
export const CSRF_HEADER_NAME = "x-csrf-token";
const CSRF_EXEMPT_PATHS = new Set([
  "/api/analytics/track",
  "/api/security/turnstile"
]);

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isMutationMethod(method) {
  return MUTATION_METHODS.has(String(method || "").trim().toUpperCase());
}

export function isCsrfExemptPath(pathname) {
  const normalized = `/${String(pathname || "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")}`;
  return CSRF_EXEMPT_PATHS.has(normalized);
}
