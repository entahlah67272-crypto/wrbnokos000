import { normalizeLanguage } from "@/lib/site-settings";

export const UI_LANGUAGE_STORAGE_KEY = "aryashop_ui_language";
export const UI_LANGUAGE_EVENT = "ui-language-changed";
const UI_LANGUAGE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const LEGACY_LANGUAGE_PATH_REGEX = /^\/(id|en)(?=\/|$)/i;
const STATIC_FILE_REGEX = /\.[^/]+$/;

function setLanguageCookie(language) {
  if (typeof document === "undefined") {
    return;
  }

  const nextLanguage = normalizeLanguage(language);
  const secure = typeof window !== "undefined" && window.location?.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${UI_LANGUAGE_STORAGE_KEY}=${nextLanguage}; Path=/; Max-Age=${UI_LANGUAGE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

function syncLanguagePath() {
  // Disabled: We want to preserve localized paths like /id and /en in the URL.
  return;
}

export function getStoredUiLanguage() {
  if (typeof window === "undefined") {
    return "";
  }

  try {
    const value = window.localStorage.getItem(UI_LANGUAGE_STORAGE_KEY);
    if (!value) {
      return "";
    }

    return normalizeLanguage(value);
  } catch {
    return "";
  }
}

export function setStoredUiLanguage(language) {
  const nextLanguage = normalizeLanguage(language);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, nextLanguage);
    } catch {
      // Ignore storage write failure.
    }
  }

  setLanguageCookie(nextLanguage);
  syncLanguagePath();

  return nextLanguage;
}

export function applyDocumentLanguage(language) {
  if (typeof document === "undefined") {
    return normalizeLanguage(language);
  }

  const nextLanguage = normalizeLanguage(language);
  document.documentElement.lang = nextLanguage;
  return nextLanguage;
}

export function broadcastUiLanguageChange(language) {
  const nextLanguage = setStoredUiLanguage(language);
  applyDocumentLanguage(nextLanguage);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(UI_LANGUAGE_EVENT, {
        detail: {
          language: nextLanguage
        }
      })
    );
  }

  return nextLanguage;
}
