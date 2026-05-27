"use client";

import { useEffect } from "react";

const TARGET_MESSAGE = "Cannot assign to read only property 'open'";
const EXTENSION_PREFIX = "chrome-extension://";

function shouldIgnore(errorMessage, stack, filename) {
  const message = String(errorMessage || "");
  const trace = String(stack || "");
  const file = String(filename || "");

  const isTargetMessage = message.includes(TARGET_MESSAGE) || message.includes("removeChild' on 'Node'");
  const comesFromExtension =
    file.startsWith(EXTENSION_PREFIX) || 
    trace.includes(EXTENSION_PREFIX) || 
    message.includes(EXTENSION_PREFIX) ||
    trace.includes("translate.googleapis.com") ||
    message.includes("Node.removeChild");

  return isTargetMessage || comesFromExtension;
}

export default function ExtensionErrorGuard({ children }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") {
      return;
    }

    function onWindowError(event) {
      if (shouldIgnore(event?.message, event?.error?.stack, event?.filename)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    function onUnhandledRejection(event) {
      const reason = event?.reason;
      if (shouldIgnore(reason?.message, reason?.stack, "")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    window.addEventListener("error", onWindowError, true);
    window.addEventListener("unhandledrejection", onUnhandledRejection, true);

    return () => {
      window.removeEventListener("error", onWindowError, true);
      window.removeEventListener("unhandledrejection", onUnhandledRejection, true);
    };
  }, []);

  return <>{children}</>;
}

