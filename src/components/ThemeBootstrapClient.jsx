"use client";

import { useEffect, useLayoutEffect } from "react";
import { applyDocumentLanguage, getStoredUiLanguage } from "@/lib/ui-language";

const GTM_CONTAINER_ID = "GTM-5HW9XDMH";

export default function ThemeBootstrapClient() {
  useLayoutEffect(() => {
    try {
      // Force light mode - dark mode is disabled
      if (typeof document !== "undefined") {
        document.documentElement.setAttribute("data-theme", "light");
        document.documentElement.style.colorScheme = "light";
      }
      
      const storedLanguage = getStoredUiLanguage();
      if (storedLanguage) {
        applyDocumentLanguage(storedLanguage);
      }
    } catch {
      // Keep defaults when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    if (window.__gtmInitialized) {
      return;
    }

    window.__gtmInitialized = true;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      "gtm.start": Date.now(),
      event: "gtm.js"
    });

    const scriptId = "gtm-script-main";
    if (document.getElementById(scriptId)) {
      return;
    }

    const firstScript = document.getElementsByTagName("script")[0];
    const loadGtmScript = () => {
      if (document.getElementById(scriptId)) {
        return;
      }

      const script = document.createElement("script");
      script.id = scriptId;
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`;

      if (firstScript?.parentNode) {
        firstScript.parentNode.insertBefore(script, firstScript);
        return;
      }

      document.head.appendChild(script);
    };

    let timeoutId = null;
    let idleId = null;

    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(loadGtmScript, { timeout: 3500 });
    } else {
      timeoutId = window.setTimeout(loadGtmScript, 1800);
    }

    return () => {
      if (typeof window.cancelIdleCallback === "function" && idleId !== null) {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  return null;
}
