"use client";

import { useEffect } from "react";
import { UI_LANGUAGE_EVENT } from "@/lib/ui-language";
import { showSuccessAlert } from "@/lib/sweetalert";

/**
 * Hook untuk menampilkan notifikasi ketika bahasa berubah
 */
export function useLanguageNotification() {
  useEffect(() => {
    const handleLanguageChange = async (event) => {
      const nextLanguage = event?.detail?.language || "";
      
      if (!nextLanguage) return;

      const languageName = nextLanguage === "id" ? "Bahasa Indonesia" : "English";
      const message = nextLanguage === "id" 
        ? "Bahasa telah diubah ke Bahasa Indonesia"
        : "Language has been changed to English";

      try {
        await showSuccessAlert("Bahasa Berubah", message, {
          timer: 2000,
          timerProgressBar: true,
          willOpen: () => {
            // Dispatch custom event for other components to react
            window.dispatchEvent(new CustomEvent("language-notification", {
              detail: { language: nextLanguage, name: languageName }
            }));
          }
        });
      } catch {
        // Silent catch - alert might be dismissed
      }
    };

    window.addEventListener(UI_LANGUAGE_EVENT, handleLanguageChange);

    return () => {
      window.removeEventListener(UI_LANGUAGE_EVENT, handleLanguageChange);
    };
  }, []);
}

/**
 * Hook untuk listen ke language change events
 */
export function useOnLanguageChange(callback) {
  useEffect(() => {
    const handleLanguageChange = (event) => {
      const nextLanguage = event?.detail?.language || "";
      if (nextLanguage && callback) {
        callback(nextLanguage);
      }
    };

    window.addEventListener(UI_LANGUAGE_EVENT, handleLanguageChange);

    return () => {
      window.removeEventListener(UI_LANGUAGE_EVENT, handleLanguageChange);
    };
  }, [callback]);
}
