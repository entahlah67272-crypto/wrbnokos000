/**
 * Basic sanitization to prevent XSS and keep strings clean.
 */

const CONTROL_CHARACTER_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const CONTROL_CHARACTER_TEST_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const HTML_TAG_REGEX = /<\s*\/?\s*[a-z][^>]*>/i;
const ENCODED_HTML_REGEX = /(?:%3c|%3e|&lt;|&gt;|&#0*60;|&#0*62;|&#x0*3c;|&#x0*3e;)/i;
const SCRIPT_URL_REGEX = /\b(?:javascript|data|vbscript)\s*:/i;
const EVENT_HANDLER_REGEX = /\bon[a-z]+\s*=/i;

export function hasControlCharacters(value) {
  return CONTROL_CHARACTER_TEST_REGEX.test(String(value || ""));
}

export function normalizeTextInput(value, options = {}) {
  const { maxLength = 1000, collapseWhitespace = false } = options;
  let text = typeof value === "string" ? value : "";

  try {
    text = text.normalize("NFKC");
  } catch {
    // Some runtimes can reject malformed unicode. Keep the original string.
  }

  text = text.replace(CONTROL_CHARACTER_REGEX, "").trim();

  if (collapseWhitespace) {
    text = text.replace(/\s+/g, " ");
  }

  if (Number.isFinite(maxLength) && maxLength > 0) {
    text = text.slice(0, maxLength);
  }

  return text;
}

export function containsUnsafeHtml(value) {
  const normalized = normalizeTextInput(value, { maxLength: 2000 });
  return (
    HTML_TAG_REGEX.test(normalized) ||
    ENCODED_HTML_REGEX.test(normalized) ||
    SCRIPT_URL_REGEX.test(normalized) ||
    EVENT_HANDLER_REGEX.test(normalized) ||
    normalized.includes("<") ||
    normalized.includes(">")
  );
}

export function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (m) => {
    switch (m) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "\"": return "&quot;";
      case "'": return "&#039;";
      default: return m;
    }
  });
}

export function normalizeDisplayNameInput(name) {
  return normalizeTextInput(name, { maxLength: 100, collapseWhitespace: true });
}

export function normalizeEmailInput(email) {
  return normalizeTextInput(email, { maxLength: 255 }).toLowerCase();
}

/**
 * Removes HTML tags from a string.
 * @param {string} str 
 * @returns {string}
 */
export function sanitizeHtml(str) {
  if (typeof str !== "string") return "";
  const withoutTags = normalizeTextInput(str).replace(/<[^>]*>?/gm, "");
  return escapeHtml(withoutTags);
}

/**
 * Validates if a string is a clean username/display name.
 * @param {string} name 
 * @returns {boolean}
 */
export function isValidDisplayName(name) {
  const normalized = normalizeDisplayNameInput(name);
  if (!normalized || normalized.length < 3 || normalized.length > 100) return false;
  if (containsUnsafeHtml(normalized)) return false;
  return !/[<>"'`&=]/.test(normalized);
}

/**
 * Validates email format strictly.
 * @param {string} email 
 * @returns {boolean}
 */
export function isValidEmail(email) {
  const normalized = normalizeEmailInput(email);
  if (!normalized || normalized.length > 255) return false;
  if (containsUnsafeHtml(normalized)) return false;
  const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return regex.test(normalized);
}

/**
 * Validates password against a basic policy:
 * - 8 to 72 chars (bcrypt-safe upper bound)
 * - must include uppercase, lowercase, and number
 * - no leading/trailing spaces
 * @param {string} password
 * @returns {boolean}
 */
export function isStrongPassword(password) {
  if (typeof password !== "string") return false;
  if (password !== password.trim()) return false;
  if (hasControlCharacters(password)) return false;
  if (password.length < 8 || password.length > 72) return false;
  return /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password);
}
