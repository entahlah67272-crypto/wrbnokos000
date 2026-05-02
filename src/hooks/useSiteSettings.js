"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { getDefaultSiteSettings } from "@/lib/site-settings";
import {
  applyDocumentLanguage,
  getStoredUiLanguage,
  setStoredUiLanguage,
  UI_LANGUAGE_EVENT
} from "@/lib/ui-language";

function getInitialSiteSettings() {
  return getDefaultSiteSettings();
}

export default function useSiteSettings() {
  const [languageOverride, setLanguageOverride] = useState(() => getStoredUiLanguage());

  const { data } = useSWR("/api/site-settings", {
    dedupingInterval: 10_000,
    revalidateOnFocus: true,
    keepPreviousData: true
  });

  const siteSettings = useMemo(() => {
    const defaults = getInitialSiteSettings();
    const remoteSettings = data?.siteSettings && typeof data.siteSettings === "object" ? data.siteSettings : {};
    const merged = {
      ...defaults,
      ...remoteSettings
    };

    const resolvedLanguage =
      data?.languageSource === "user"
        ? remoteSettings.language || merged.language || defaults.language
        : languageOverride || merged.language || defaults.language;

    return {
      ...merged,
      language: resolvedLanguage,
      popupData: data?.popup
    };
  }, [data, languageOverride]);

  const themeColor = siteSettings.themeColor;
  const themeRadius = siteSettings.themeRadius;
  const themeShadow = siteSettings.themeShadow;

  useEffect(() => {
    applyDocumentLanguage(siteSettings.language);
    if (getStoredUiLanguage() !== siteSettings.language) {
      setStoredUiLanguage(siteSettings.language);
    }
  }, [siteSettings.language]);

  useEffect(() => {
    function handleLanguageChange(event) {
      const nextLanguage = event?.detail?.language || getStoredUiLanguage();
      if (!nextLanguage) {
        return;
      }

      setLanguageOverride(nextLanguage);
    }

    window.addEventListener(UI_LANGUAGE_EVENT, handleLanguageChange);
    return () => {
      window.removeEventListener(UI_LANGUAGE_EVENT, handleLanguageChange);
    };
  }, []);

  // Handle CSS Variable Injection for Admin Appearance Settings
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const styleId = "kv-admin-styles";
    let styleTag = document.getElementById(styleId);

    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = styleId;
      document.head.appendChild(styleTag);
    }

    // Map shadow keywords to actual CSS values
    const shadowMap = {
      none: "none",
      light: "0 1px 3px rgba(0,0,0,0.08)",
      soft: "0 4px 14px rgba(0,0,0,0.09)",
      strong: "0 8px 30px rgba(0,0,0,0.15)"
    };

    const vars = [
      `--green: ${themeColor} !important`,
      `--green-dark: ${themeColor} !important`, 
      `--radius-md: ${themeRadius} !important`,
      `--shadow-sm: ${shadowMap[themeShadow] || shadowMap.soft} !important`
    ];

    styleTag.innerHTML = `:root:root, :root[data-accent="emerald"] { ${vars.join("; ")}; }`;
  }, [themeColor, themeRadius, themeShadow]);

  return siteSettings;
}
