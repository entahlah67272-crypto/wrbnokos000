"use client";

import { useEffect } from "react";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, isMutationMethod } from "@/lib/csrf-config";

function readCookie(name) {
  const cookieString = String(document.cookie || "");
  if (!cookieString) {
    return "";
  }

  const target = `${encodeURIComponent(name)}=`;
  const parts = cookieString.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(target)) {
      continue;
    }

    const value = trimmed.slice(target.length);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  return "";
}

function isSameOriginMutation(url, method) {
  if (!isMutationMethod(method)) {
    return false;
  }

  try {
    const resolvedUrl = new URL(String(url || ""), window.location.href);
    return resolvedUrl.origin === window.location.origin;
  } catch {
    return false;
  }
}

export default function CsrfClientBootstrap() {
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    const originalXhrOpen = XMLHttpRequest.prototype.open;
    const originalXhrSend = XMLHttpRequest.prototype.send;
    const originalXhrSetHeader = XMLHttpRequest.prototype.setRequestHeader;

    window.fetch = function csrfAwareFetch(input, init = {}) {
      const requestUrl =
        typeof input === "string" || input instanceof URL
          ? String(input)
          : String(input?.url || "");
      const requestMethod =
        String(init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();

      if (!isSameOriginMutation(requestUrl, requestMethod)) {
        return originalFetch(input, init);
      }

      const csrfToken = readCookie(CSRF_COOKIE_NAME);
      if (!csrfToken) {
        return originalFetch(input, init);
      }

      if (input instanceof Request) {
        const headers = new Headers(input.headers || {});
        const initHeaders = new Headers(init?.headers || {});
        if (!headers.has(CSRF_HEADER_NAME) && !initHeaders.has(CSRF_HEADER_NAME)) {
          headers.set(CSRF_HEADER_NAME, csrfToken);
        }
        const nextRequest = new Request(input, {
          ...init,
          headers
        });
        return originalFetch(nextRequest);
      }

      const headers = new Headers(init?.headers || {});
      if (!headers.has(CSRF_HEADER_NAME)) {
        headers.set(CSRF_HEADER_NAME, csrfToken);
      }

      return originalFetch(input, {
        ...init,
        headers
      });
    };

    XMLHttpRequest.prototype.open = function csrfAwareOpen(method, url, ...rest) {
      this.__csrfMethod = String(method || "GET").toUpperCase();
      this.__csrfUrl = String(url || "");
      return originalXhrOpen.call(this, method, url, ...rest);
    };

    XMLHttpRequest.prototype.send = function csrfAwareSend(body) {
      if (isSameOriginMutation(this.__csrfUrl, this.__csrfMethod)) {
        const csrfToken = readCookie(CSRF_COOKIE_NAME);
        if (csrfToken) {
          try {
            originalXhrSetHeader.call(this, CSRF_HEADER_NAME, csrfToken);
          } catch {
            // Ignore header injection failure and proceed with normal request flow.
          }
        }
      }

      return originalXhrSend.call(this, body);
    };

    return () => {
      window.fetch = originalFetch;
      XMLHttpRequest.prototype.open = originalXhrOpen;
      XMLHttpRequest.prototype.send = originalXhrSend;
    };
  }, []);

  return null;
}

