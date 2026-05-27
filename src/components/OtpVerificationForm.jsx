"use client";

import { useState, useRef, useEffect } from "react";
import { showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";

export default function OtpVerificationForm({ sessionId, email, expiresAt, otpMethod, telegramUser, onSuccess, onCancel, onExpiresAtUpdate, copy }) {
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const inputRef = useRef(null);

  const isTelegram = String(otpMethod).toLowerCase() === "telegram";
  const isWhatsapp = String(otpMethod).toLowerCase() === "whatsapp";

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!expiresAt) return;
    
    const updateTimer = () => {
      const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => {
        setResendCooldown(resendCooldown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!otp || otp.length !== 6) {
      await showErrorAlert("Kode OTP Tidak Valid", "Silakan masukkan 6 digit kode OTP.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/login/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          otp,
          action: "verify"
        })
      });

      const data = await response.json();

      if (!response.ok) {
        await showErrorAlert(copy.login_failed || "Verifikasi Gagal", data.message || "Kode OTP salah.");
        setOtp("");
        return;
      }

      await showSuccessAlert(copy.login_success || "Login Berhasil", "Anda akan diarahkan ke dashboard...");
      window.dispatchEvent(new Event("auth-changed"));
      onSuccess(data.user);
    } catch (error) {
      console.error("OTP verification error:", error);
      await showErrorAlert("Terjadi Kesalahan", "Gagal memverifikasi OTP. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      const response = await fetch("/api/auth/login/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          action: "resend"
        })
      });

      const data = await response.json();

      if (!response.ok) {
        await showErrorAlert("Gagal Mengirim Ulang", data.message || "Silakan coba lagi nanti.");
        return;
      }

      await showSuccessAlert(
        isTelegram ? "OTP Terkirim (Telegram)" : isWhatsapp ? "OTP Terkirim (WhatsApp)" : "OTP Terkirim (Email)", 
        isTelegram ? "Kode OTP baru telah dikirim ke Telegram Anda." : isWhatsapp ? "Kode OTP baru telah dikirim ke WhatsApp Anda." : "Kode OTP baru telah dikirim ke email Anda."
      );
      setOtp("");
      if (data.expiresAt && typeof onExpiresAtUpdate === "function") {
        onExpiresAtUpdate(data.expiresAt);
      }
      setResendCooldown(30);
      inputRef.current?.focus();
    } catch (error) {
      console.error("Resend OTP error:", error);
      await showErrorAlert("Terjadi Kesalahan", "Gagal mengirim ulang OTP.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="kv-otp-verification" style={{
      animation: "slideInUp 0.3s ease-out"
    }}>
      <div style={{ marginBottom: "24px", textAlign: "center" }}>
        <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "8px" }}>
          Verifikasi OTP
        </h2>
        <p style={{ color: "var(--muted)", fontSize: "14px" }}>
          {isTelegram 
            ? "Kami telah mengirim kode 6 digit ke Telegram Anda" 
            : isWhatsapp
            ? "Kami telah mengirim kode 6 digit ke WhatsApp Anda"
            : "Kami telah mengirim kode 6 digit ke email Anda"}
        </p>
        {!isTelegram && !isWhatsapp && email && (
          <p style={{ color: "var(--text)", fontSize: "14px", fontWeight: "500", marginTop: "4px" }}>
            {email}
          </p>
        )}
        {isWhatsapp && email && (
          <p style={{ color: "var(--green)", fontSize: "14px", fontWeight: "600", marginTop: "4px" }}>
            <i className="bi bi-whatsapp me-1"></i> {email}
          </p>
        )}
        {isTelegram && (
          <p style={{ color: "var(--green)", fontSize: "14px", fontWeight: "600", marginTop: "4px" }}>
            <i className="bi bi-telegram me-1"></i> {telegramUser || "Telegram Bot"}
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} style={{ marginBottom: "20px" }}>
        <div className="kv-form-group">
          <label style={{ display: "block", marginBottom: "8px", fontSize: "14px", fontWeight: "500" }}>
            Kode OTP
          </label>
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            maxLength="6"
            pattern="[0-9]{6}"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            style={{
              fontSize: "32px",
              letterSpacing: "8px",
              textAlign: "center",
              fontWeight: "700",
              fontFamily: "monospace"
            }}
            className="form-control"
            required
            disabled={loading}
          />
        </div>
        
        {timeLeft > 0 ? (
          <div style={{ textAlign: "center", marginBottom: "16px", fontSize: "14px", color: "var(--text)" }}>
            Berlaku hingga: <span style={{ fontWeight: "600", color: timeLeft < 60 ? "var(--red)" : "inherit" }}>{formatTime(timeLeft)}</span>
          </div>
        ) : (
          <div style={{ textAlign: "center", marginBottom: "16px", fontSize: "14px", color: "var(--red)", fontWeight: "600" }}>
            OTP telah kedaluwarsa. Silakan kirim ulang.
          </div>
        )}

        <button
          type="submit"
          className="kv-btn kv-btn-primary"
          style={{ width: "100%", marginBottom: "12px" }}
          disabled={loading || otp.length !== 6 || timeLeft === 0}
        >
          {loading ? "Memverifikasi..." : "Verifikasi"}
        </button>
      </form>

      <div style={{
        display: "flex",
        gap: "8px",
        flexWrap: "wrap",
        justifyContent: "center",
        fontSize: "13px"
      }}>
        <button
          type="button"
          onClick={handleResend}
          disabled={resending || resendCooldown > 0}
          className="kv-link-btn"
          style={{
            opacity: resending || resendCooldown > 0 ? 0.5 : 1,
            cursor: resending || resendCooldown > 0 ? "not-allowed" : "pointer"
          }}
        >
          {resendCooldown > 0 ? `Kirim Ulang (${resendCooldown}s)` : "Kirim Ulang OTP"}
        </button>

        <span style={{ color: "var(--border)" }}>•</span>

        <button
          type="button"
          onClick={onCancel}
          className="kv-link-btn"
          style={{ cursor: "pointer" }}
        >
          Batalkan
        </button>
      </div>

      <style>{`
        .kv-link-btn {
          background: none;
          border: none;
          padding: 0;
          color: var(--green);
          cursor: pointer;
          font-weight: 500;
          transition: all 0.2s;
        }

        .kv-link-btn:hover:not(:disabled) {
          text-decoration: underline;
        }

        .kv-link-btn:disabled {
          color: var(--muted);
        }
      `}</style>
    </div>
  );
}
