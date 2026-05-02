export const THEME_STORAGE_KEY = "kv_theme";
export const THEME_MODE_STORAGE_KEY = "kv_theme_mode";
export const THEME_ACCENT_STORAGE_KEY = "kv_accent";
export const THEME_PREFERENCE_EVENT = "theme-preferences-changed";

const VALID_THEME_MODES = ["light", "dark", "system"];
const VALID_ACCENTS = ["emerald", "blue", "amber", "rose", "violet"];

export const ACCENT_OPTIONS = [
  { id: "emerald", color: "#22c55e" },
  { id: "blue", color: "#3b82f6" },
  { id: "amber", color: "#f59e0b" },
  { id: "rose", color: "#f43f5e" },
  { id: "violet", color: "#8b5cf6" }
];

export function normalizeThemeMode(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return VALID_THEME_MODES.includes(normalized) ? normalized : "system";
}

export function normalizeAccent(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return VALID_ACCENTS.includes(normalized) ? normalized : "blue";
}

export function resolveTheme(mode) {
  // Dark mode disabled - always return light
  return "light";
}

export function getStoredThemeMode() {
  // Dark mode disabled - always return light
  return "light";
}

export function getStoredAccent() {
  if (typeof window === "undefined") {
    return "blue";
  }

  return normalizeAccent(window.localStorage.getItem(THEME_ACCENT_STORAGE_KEY));
}

export function readThemePreferences() {
  const mode = getStoredThemeMode();
  const accent = getStoredAccent();
  const theme = resolveTheme(mode);

  return { mode, accent, theme };
}

export function applyThemePreferences({ mode, accent } = {}) {
  // Dark mode disabled - always use light theme
  const nextMode = "light";
  const nextAccent = normalizeAccent(accent || getStoredAccent());
  const nextTheme = "light";

  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", "light");
    document.documentElement.setAttribute("data-theme-mode", "light");
    document.documentElement.setAttribute("data-accent", nextAccent);
    document.documentElement.style.colorScheme = "light";
  }

  if (typeof window !== "undefined") {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, "light");
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    window.localStorage.setItem(THEME_ACCENT_STORAGE_KEY, nextAccent);
  }

  return {
    mode: nextMode,
    accent: nextAccent,
    theme: nextTheme
  };
}

export function broadcastThemePreferences(preferences) {
  const nextPreferences = applyThemePreferences(preferences);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(THEME_PREFERENCE_EVENT, {
        detail: nextPreferences
      })
    );
  }

  return nextPreferences;
}

export function listenToSystemThemeChange(handler) {
  if (typeof window === "undefined" || !window.matchMedia) {
    return () => {};
  }

  const query = window.matchMedia("(prefers-color-scheme: dark)");
  const listener = (e) => {
    if (getStoredThemeMode() === "system") {
      handler(e.matches ? "dark" : "light");
    }
  };

  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
