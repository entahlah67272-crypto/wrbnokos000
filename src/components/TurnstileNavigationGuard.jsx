"use client";

import { useEffect } from "react";
import { TURNSTILE_VERIFY_PATH } from "@/lib/turnstile-shared";

function isTurnstileVerificationUrl(value) {
  try {
    const url = new URL(String(value || ""), window.location.href);
    if (url.origin !== window.location.origin) return false;

    // Accept both:
    //   /security-verification
    //   /{locale}/security-verification
    const pathname = url.pathname || "";
    if (pathname === TURNSTILE_VERIFY_PATH) return true;

    const segments = pathname.split("/").filter(Boolean);
    return (
      segments.length === 2 && segments[1] === TURNSTILE_VERIFY_PATH.replace(/^\//, "")
    );
  } catch {
    return false;
  }
}


export default function TurnstileNavigationGuard() {
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);

    window.fetch = async function turnstileAwareFetch(input, init) {
      const response = await originalFetch(input, init);
      if (
        response?.redirected &&
        isTurnstileVerificationUrl(response.url) &&
        !isTurnstileVerificationUrl(window.location.href)

      ) {
        window.location.assign(response.url);
      }

      return response;
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  return null;
}
