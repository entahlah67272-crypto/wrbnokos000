import { create } from "zustand";
import { getDefaultSiteSettings } from "@/lib/site-settings";
import { getStoredUiLanguage } from "@/lib/ui-language";

function getInitialSiteSettings() {
  const defaults = getDefaultSiteSettings();

  if (typeof window === "undefined") {
    return defaults;
  }

  const storedLanguage = getStoredUiLanguage();
  if (!storedLanguage) {
    return defaults;
  }

  return {
    ...defaults,
    language: storedLanguage
  };
}

function sameSiteSettings(a, b) {
  return JSON.stringify(a || {}) === JSON.stringify(b || {});
}

export const useSiteSettingsStore = create((set, get) => ({
  siteSettings: getInitialSiteSettings(),
  languageSource: "site",
  languageOverride: getStoredUiLanguage() || "",
  setSiteSettingsPayload(payload) {
    const nextSiteSettings = payload?.siteSettings && typeof payload.siteSettings === "object"
      ? payload.siteSettings
      : get().siteSettings;
    const nextLanguageSource = String(payload?.languageSource || "site");

    if (
      sameSiteSettings(get().siteSettings, nextSiteSettings) &&
      get().languageSource === nextLanguageSource
    ) {
      return;
    }

    set({
      siteSettings: nextSiteSettings,
      languageSource: nextLanguageSource
    });
  },
  setLanguageOverride(nextLanguage) {
    const normalized = String(nextLanguage || "").trim().toLowerCase();
    if ((get().languageOverride || "") === normalized) {
      return;
    }

    set({ languageOverride: normalized });
  }
}));
