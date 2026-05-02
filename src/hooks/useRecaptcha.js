"use client";

import { useCallback } from "react";

function waitForRecaptchaReady(grecaptcha) {
  return new Promise((resolve) => {
    const timeoutId = window.setTimeout(() => resolve(false), 3000);

    try {
      grecaptcha.ready(() => {
        window.clearTimeout(timeoutId);
        resolve(true);
      });
    } catch {
      window.clearTimeout(timeoutId);
      resolve(false);
    }
  });
}

/**
 * Hook untuk menggunakan reCAPTCHA v3
 * Returns a function yang dapat dipanggil untuk mendapatkan token reCAPTCHA
 */
export function useRecaptcha() {
  const getToken = useCallback(async (action = "submit") => {
    const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
    if (!siteKey || !window.grecaptcha) {
      return null;
    }

    try {
      const isReady = await waitForRecaptchaReady(window.grecaptcha);
      if (!isReady) {
        return null;
      }

      const token = await window.grecaptcha.execute(siteKey, {
        action
      });
      return token;
    } catch (error) {
      console.warn("reCAPTCHA token unavailable:", error?.message || "unknown error");
      return null;
    }
  }, []);

  return { getToken };
}
