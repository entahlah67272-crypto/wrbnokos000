"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy } from "@/lib/ui-copy";
import {
  ACCENT_OPTIONS,
  applyThemePreferences,
  broadcastThemePreferences,
  listenToSystemThemeChange,
  readThemePreferences,
  THEME_PREFERENCE_EVENT
} from "@/lib/theme-preferences";

const MODE_OPTIONS = ["light", "dark", "system"];

function getModeIcon(mode) {
  if (mode === "dark") {
    return "bi-moon-stars-fill";
  }

  if (mode === "light") {
    return "bi-sun-fill";
  }

  return "bi-display";
}

function getInitialPreferences() {
  if (typeof window === "undefined") {
    return {
      mode: "system",
      accent: "blue",
      theme: "light"
    };
  }

  return applyThemePreferences(readThemePreferences());
}

export default function ThemeToggle() {
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  const wrapperRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [preferences, setPreferences] = useState(getInitialPreferences);

  const activeAccent = useMemo(
    () => ACCENT_OPTIONS.find((item) => item.id === preferences.accent) || ACCENT_OPTIONS[0],
    [preferences.accent]
  );

  useEffect(() => {
    function handleThemePreference(event) {
      const detail = event?.detail;
      if (!detail) {
        setPreferences(applyThemePreferences(readThemePreferences()));
        return;
      }

      setPreferences({
        mode: detail.mode,
        accent: detail.accent,
        theme: detail.theme
      });
    }

    function handlePointerDown(event) {
      if (!wrapperRef.current || wrapperRef.current.contains(event.target)) {
        return;
      }

      setOpen(false);
    }

    window.addEventListener(THEME_PREFERENCE_EVENT, handleThemePreference);
    window.addEventListener("mousedown", handlePointerDown);

    return () => {
      window.removeEventListener(THEME_PREFERENCE_EVENT, handleThemePreference);
      window.removeEventListener("mousedown", handlePointerDown);
    };
  }, []);

  useEffect(() => {
    return listenToSystemThemeChange(() => {
      const current = readThemePreferences();
      if (current.mode !== "system") {
        return;
      }

      const nextPreferences = broadcastThemePreferences({
        mode: "system",
        accent: current.accent
      });
      setPreferences(nextPreferences);
    });
  }, []);

  function updatePreferences(nextValues) {
    const nextPreferences = broadcastThemePreferences({
      mode: nextValues.mode || preferences.mode,
      accent: nextValues.accent || preferences.accent
    });
    setPreferences(nextPreferences);
  }

  return (
    <div ref={wrapperRef} className="kv-appearance-wrap">
      <button type="button" className="kv-appearance-btn" onClick={() => setOpen((current) => !current)}>
        <span className="kv-appearance-btn-icon">
          <i className={`bi ${getModeIcon(preferences.mode)}`} />
        </span>
        <span className="kv-appearance-btn-copy">
          <strong>{copy.appearance_button || "Tampilan"}</strong>
          <small>
            {(copy[`appearance_mode_${preferences.mode}`] || preferences.mode).toUpperCase()} / {(copy[`appearance_color_${activeAccent.id}`] || activeAccent.id).toUpperCase()}
          </small>
        </span>
        <span className="kv-appearance-btn-color" style={{ "--appearance-accent": activeAccent.color }} />
      </button>

      {open ? (
        <div className="kv-appearance-panel">
          <div className="kv-appearance-panel-head">
            <div>
              <strong>{copy.appearance_title || "Tampilan Aplikasi"}</strong>
              <p>{copy.appearance_subtitle || "Atur mode warna dan aksen yang dipakai di seluruh halaman."}</p>
            </div>
          </div>

          <div className="kv-appearance-section">
            <span>{copy.appearance_modeLabel || "Mode"}</span>
            <div className="kv-appearance-mode-grid">
              {MODE_OPTIONS.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`kv-appearance-chip ${preferences.mode === mode ? "active" : ""}`}
                  onClick={() => updatePreferences({ mode })}
                >
                  <i className={`bi ${getModeIcon(mode)}`} />
                  {copy[`appearance_mode_${mode}`] || mode}
                </button>
              ))}
            </div>
          </div>

          <div className="kv-appearance-section">
            <span>{copy.appearance_colorLabel || "Warna Aksen"}</span>
            <div className="kv-appearance-color-grid">
              {ACCENT_OPTIONS.map((accent) => (
                <button
                  key={accent.id}
                  type="button"
                  className={`kv-appearance-swatch ${preferences.accent === accent.id ? "active" : ""}`}
                  onClick={() => updatePreferences({ accent: accent.id })}
                >
                  <span className="kv-appearance-swatch-dot" style={{ "--appearance-accent": accent.color }} />
                  {copy[`appearance_color_${accent.id}`] || accent.id}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
