"use client";

import { useEffect } from "react";
import { THEME_PREFERENCE_EVENT } from "@/lib/theme-preferences";

/**
 * DarkModeAnimator
 * 
 * Listens for dark mode changes (manual toggle or system prefers-color-scheme)
 * and triggers animate.css animations on the <body> whenever the resolved theme
 * switches between "light" and "dark".
 * 
 * Requires animate.css to be loaded globally (load it in layout.js via CDN link).
 */

const ANIMATION_DURATION_MS = 400;
const DARK_ENTER_CLASS = "animate__fadeIn";
const LIGHT_ENTER_CLASS = "animate__fadeIn";

function getCurrentTheme() {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") || "light";
}

function triggerBodyAnimation(animationClass) {
  if (typeof document === "undefined") return;
  const target = document.body;
  if (!target) return;

  // Remove any existing animation classes first
  target.classList.remove(
    "animate__animated",
    "animate__fadeIn",
    "animate__fadeOut",
    "animate__faster",
    "animate__fast",
    "kv-theme-transitioning"
  );

  // Force reflow so re-adding the same class re-triggers the animation
  void target.offsetWidth;

  target.classList.add(
    "animate__animated",
    animationClass,
    "animate__faster",
    "kv-theme-transitioning"
  );

  const cleanup = setTimeout(() => {
    target.classList.remove(
      "animate__animated",
      animationClass,
      "animate__faster",
      "kv-theme-transitioning"
    );
  }, ANIMATION_DURATION_MS + 50);

  return cleanup;
}

export default function DarkModeAnimator() {
  useEffect(() => {
    let prevTheme = getCurrentTheme();

    // ── 1. React to manual theme toggle ──────────────────────
    function handleThemeChanged(event) {
      const nextTheme = event?.detail?.theme || getCurrentTheme();
      if (nextTheme === prevTheme) return;

      prevTheme = nextTheme;
      triggerBodyAnimation(nextTheme === "dark" ? DARK_ENTER_CLASS : LIGHT_ENTER_CLASS);
    }

    window.addEventListener(THEME_PREFERENCE_EVENT, handleThemeChanged);

    // ── 2. React to system prefers-color-scheme changes ──────
    let mediaQuery = null;

    try {
      mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

      function handleSystemTheme(e) {
        // Only respond to system‑driven changes (when stored mode is "system")
        const stored = window.localStorage.getItem("kv_theme_mode") || "light";
        if (stored !== "system") return;

        const nextTheme = e.matches ? "dark" : "light";
        if (nextTheme === prevTheme) return;

        prevTheme = nextTheme;
        triggerBodyAnimation(nextTheme === "dark" ? DARK_ENTER_CLASS : LIGHT_ENTER_CLASS);
      }

      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", handleSystemTheme);
      } else {
        // Safari < 14 fallback
        mediaQuery.addListener(handleSystemTheme);
      }

      return () => {
        window.removeEventListener(THEME_PREFERENCE_EVENT, handleThemeChanged);
        if (typeof mediaQuery.removeEventListener === "function") {
          mediaQuery.removeEventListener("change", handleSystemTheme);
        } else {
          mediaQuery.removeListener(handleSystemTheme);
        }
      };
    } catch {
      return () => {
        window.removeEventListener(THEME_PREFERENCE_EVENT, handleThemeChanged);
      };
    }
  }, []);

  return null;
}
