"use client";

import Script from "next/script";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TURNSTILE_API_PATH, normalizeTurnstileNextPath } from "@/lib/turnstile-shared";

export default function TurnstileVerification({
  siteKey,
  action,
  isConfigured = false,
  nextPath = "/"
}) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [status, setStatus] = useState(isConfigured ? "loading" : "not-configured");
  const [message, setMessage] = useState(
    isConfigured ? "Memastikan koneksi Anda aman..." : "Cloudflare Turnstile belum dikonfigurasi."
  );
  const safeNextPath = useMemo(() => normalizeTurnstileNextPath(nextPath), [nextPath]);

  const resetWidget = useCallback(() => {
    if (window.turnstile && widgetIdRef.current !== null) {
      window.turnstile.reset(widgetIdRef.current);
    }
    setStatus("ready");
    setMessage("Selesaikan verifikasi untuk melanjutkan.");
  }, []);

  const verifyToken = useCallback(
    async (token) => {
      setStatus("verifying");
      setMessage("Memvalidasi token keamanan...");

      try {
        const response = await fetch(TURNSTILE_API_PATH, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ token })
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data?.success) {
          throw new Error(data?.message || "Verifikasi keamanan gagal.");
        }

        setStatus("success");
        setMessage("Verifikasi berhasil. Membuka halaman...");
        window.setTimeout(() => {
          // Redirect to the intended path
          window.location.replace(safeNextPath);
        }, 100);
      } catch (error) {
        setStatus("error");
        setMessage(error?.message || "Verifikasi keamanan gagal. Silakan coba lagi.");
        window.setTimeout(() => {
          resetWidget();
        }, 800);
      }
    },
    [resetWidget]
  );

  const renderWidget = useCallback(() => {
    if (!isConfigured || !siteKey || !containerRef.current || !window.turnstile || widgetIdRef.current !== null) {
      return;
    }

    widgetIdRef.current = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      action,
      theme: "auto",
      callback: verifyToken,
      "error-callback": () => {
        setStatus("error");
        setMessage("Challenge tidak bisa dimuat. Periksa koneksi lalu coba lagi.");
      },
      "expired-callback": () => {
        setStatus("expired");
        setMessage("Token verifikasi kedaluwarsa. Jalankan challenge lagi.");
      }
    });
    setStatus("ready");
    setMessage("Selesaikan verifikasi untuk melanjutkan.");
  }, [action, isConfigured, siteKey, verifyToken]);

  useEffect(() => {
    if (!scriptReady || !isConfigured || !siteKey) {
      return;
    }
    
    const timeoutId = window.setTimeout(() => {
      renderWidget();
    }, 50);
    
    return () => window.clearTimeout(timeoutId);
  }, [scriptReady, isConfigured, siteKey, action, verifyToken, renderWidget]);

  useEffect(() => {
    return () => {
      if (window.turnstile && widgetIdRef.current !== null) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, []);

  const showRetry = status === "error" || status === "expired";
  const isBusy = status === "loading" || status === "verifying";

  return (
    <div className="security-overlay">
      {isConfigured && (
        <Script
          id="cloudflare-turnstile"
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={() => {
            if (window.turnstile) {
              setScriptReady(true);
            }
          }}
          onError={() => {
            setStatus("error");
            setMessage("Script Cloudflare Turnstile gagal dimuat.");
          }}
        />
      )}

      <div className="overlay-content">
        <div className="security-panel animate__animated animate__zoomIn">
          <div className="security-header">
            <div className="security-icon">
              <i className="bi bi-shield-lock-fill" />
            </div>
            <h3>Pemeriksaan Keamanan</h3>
            <p>{message}</p>
          </div>

          <div className="widget-container">
            {isConfigured ? (
              <div ref={containerRef} className="turnstile-widget" />
            ) : (
              <div className="alert alert-danger small">
                <i className="bi bi-exclamation-triangle-fill me-2" />
                API Key Turnstile belum dikonfigurasi.
              </div>
            )}
          </div>

          <div className={`security-status status-${status}`}>
            {isBusy ? (
              <div className="spinner-border spinner-border-sm me-2" />
            ) : (
              <i className={`bi ${status === "success" ? "bi-check-circle-fill text-success" : "bi-shield-fill-check text-primary"} me-2`} />
            )}
            <span>{status === "success" ? "Akses Disetujui" : "Sistem Keamanan Aktif"}</span>
          </div>

          {showRetry && (
            <button type="button" className="retry-btn" onClick={resetWidget}>
              <i className="bi bi-arrow-clockwise me-2" /> Coba Lagi
            </button>
          )}

          <div className="footer-text">
            Sistem verifikasi otomatis oleh Cloudflare
          </div>
        </div>
      </div>

      <style jsx global>{`
        .security-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 100000;
          background: rgba(248, 250, 252, 0.8);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
        }

        .overlay-content {
          width: 100%;
          max-width: 400px;
        }

        .security-panel {
          background: #ffffff;
          border-radius: 24px;
          padding: 40px 32px;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.15);
          text-align: center;
          border: 1px solid rgba(0, 0, 0, 0.05);
        }

        .security-icon {
          width: 64px;
          height: 64px;
          background: #eff6ff;
          color: #3b82f6;
          border-radius: 20px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 2rem;
          margin: 0 auto 24px;
        }

        .security-header h3 {
          font-size: 1.5rem;
          font-weight: 800;
          color: #0f172a;
          margin-bottom: 8px;
        }

        .security-header p {
          color: #64748b;
          font-size: 0.95rem;
          margin-bottom: 32px;
          line-height: 1.5;
        }

        .widget-container {
          display: flex;
          justify-content: center;
          margin-bottom: 24px;
          min-height: 65px;
        }

        .security-status {
          display: inline-flex;
          align-items: center;
          padding: 8px 16px;
          background: #f8fafc;
          border-radius: 100px;
          font-size: 0.85rem;
          font-weight: 700;
          color: #475569;
          margin-bottom: 24px;
        }

        .status-success {
          background: #f0fdf4;
          color: #166534;
        }

        .retry-btn {
          width: 100%;
          padding: 12px;
          border-radius: 12px;
          background: #3b82f6;
          color: white;
          border: none;
          font-weight: 700;
          margin-bottom: 20px;
          transition: all 0.2s;
        }

        .retry-btn:hover {
          background: #2563eb;
          transform: translateY(-1px);
        }

        .footer-text {
          font-size: 0.75rem;
          color: #94a3b8;
        }

        [data-theme="dark"] .security-panel {
          background: #1e293b;
          border-color: rgba(255, 255, 255, 0.1);
        }

        [data-theme="dark"] .security-header h3 { color: #f8fafc; }
        [data-theme="dark"] .security-header p { color: #94a3b8; }
        [data-theme="dark"] .security-overlay { background: rgba(15, 23, 42, 0.85); }
        [data-theme="dark"] .security-icon { background: rgba(59, 130, 246, 0.1); }
      `}</style>
    </div>
  );
}
