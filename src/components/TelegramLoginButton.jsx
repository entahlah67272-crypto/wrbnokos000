"use client";

import { useEffect, useEffectEvent, useRef } from "react";

export default function TelegramLoginButton({ botUsername, onAuth, buttonSize = "large", disabled = false }) {
  const containerRef = useRef(null);
  const callbackNameRef = useRef("");  const scriptRef = useRef(null);
  const normalizedBotUsername = String(botUsername || "").trim().replace(/^@+/, "");
  const handleAuth = useEffectEvent((user) => {
    onAuth?.(user);
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!normalizedBotUsername || !container) return;

    // Remove existing widget if any
    if (scriptRef.current && container.contains(scriptRef.current)) {
      container.removeChild(scriptRef.current);
    }
    container.innerHTML = "";

    if (disabled) {
      return undefined;
    }

    const callbackName = `onTelegramAuth_${Math.random().toString(36).slice(2)}`;
    callbackNameRef.current = callbackName;

    // Use a unique callback name per widget instance to avoid collisions on re-render
    window[callbackName] = (user) => {
      console.log("[TelegramButton] Auth callback invoked with user:", { id: user?.id, username: user?.username, hash: !!user?.hash });
      if (user) {
        handleAuth(user);
      }
    };

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", normalizedBotUsername);
    script.setAttribute("data-size", buttonSize);
    script.setAttribute("data-radius", "10");
    script.setAttribute("data-onauth", `${callbackName}(user)`);
    script.setAttribute("data-request-access", "write");
    script.async = true;
    script.onerror = () => {
      console.error("[TelegramButton] Failed to load Telegram widget script");
      if (container) {
        container.innerHTML = `<div class="text-danger small mt-2">
          <i class="bi bi-exclamation-triangle-fill me-1"></i>
          Gagal memuat widget Telegram. Pastikan koneksi lancar atau matikan AdBlock.
        </div>`;
      }
    };

    scriptRef.current = script;
    container.appendChild(script);

    return () => {
      if (callbackNameRef.current && window[callbackNameRef.current]) {
        delete window[callbackNameRef.current];
        callbackNameRef.current = "";
      }
      if (scriptRef.current && container.contains(scriptRef.current)) {
        container.removeChild(scriptRef.current);
        scriptRef.current = null;
      }
    };
    // Only re-run if botUsername or buttonSize change — NOT onAuth (handled via ref)
  }, [normalizedBotUsername, disabled, buttonSize]);

  return (
    <div
      className="kv-telegram-widget-container"
      ref={containerRef}
      style={{
        display: "flex",
        justifyContent: "center",
        margin: "10px 0",
        opacity: disabled ? 0.6 : 1,
        pointerEvents: disabled ? "none" : "auto"
      }}
    />
  );
}
