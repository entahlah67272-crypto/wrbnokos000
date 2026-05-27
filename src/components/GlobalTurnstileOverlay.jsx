"use client";

import { useEffect, useState } from "react";
import TurnstileVerification from "./TurnstileVerification";

export default function GlobalTurnstileOverlay({ siteKey, action, isConfigured, nextPath }) {
  const [currentPath, setCurrentPath] = useState(nextPath || "/");

  useEffect(() => {
    // If nextPath was not provided or we want to be absolutely sure we use the current URL
    if (!nextPath) {
      setCurrentPath(window.location.pathname + window.location.search);
    }

    // Disable scrolling when overlay is active
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  return (
    <div
      className="kv-security-overlay-root"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 999999,
        backgroundColor: "rgba(240, 244, 248, 0.72)",
        backdropFilter: "blur(20px) saturate(160%)",
        WebkitBackdropFilter: "blur(20px) saturate(160%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        animation: "kvFadeIn 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards"
      }}
    >
      <div className="kv-security-overlay-container" style={{ width: "100%", maxWidth: "440px" }}>
        <TurnstileVerification
          siteKey={siteKey}
          action={action}
          isConfigured={isConfigured}
          nextPath={currentPath}
        />
      </div>
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes kvFadeIn {
          from { opacity: 0; transform: scale(1.05); }
          to { opacity: 1; transform: scale(1); }
        }
        .kv-security-overlay-root {
          background-color: rgba(240, 244, 248, 0.72);
        }
        :root[data-theme="dark"] .kv-security-overlay-root {
          background-color: rgba(10, 15, 26, 0.82) !important;
        }
        .kv-security-overlay-container .security-overlay {
          background: transparent !important;
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
          position: relative !important;
          min-height: auto !important;
          padding: 0 !important;
        }
        .kv-security-overlay-container .security-panel {
          border: 1px solid rgba(var(--accent-rgb), 0.2) !important;
          box-shadow: 0 30px 60px -12px rgba(0, 0, 0, 0.3), 0 0 20px rgba(var(--accent-rgb), 0.1) !important;
          transform: translateY(0);
          transition: transform 0.3s ease;
          margin: 0 !important;
        }
      `}} />
    </div>
  );
}



