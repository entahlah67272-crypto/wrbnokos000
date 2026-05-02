"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy } from "@/lib/ui-copy";
import { showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";

function isExternalUrl(value) {
  const src = String(value || "").trim();
  return src.startsWith("http://") || src.startsWith("https://") || src.startsWith("//");
}

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const faviconSrc = siteSettings.faviconUrl || "/favicon.png";
  const useNativeFaviconImage = isExternalUrl(faviconSrc);

  if (!token) {
    return (
      <div className="kv-auth-body kv-auth-status">
        <div className="kv-auth-status-icon">
          <i className="bi bi-exclamation-triangle-fill" />
        </div>
        <h3 className="kv-auth-status-title">{copy.reset_invalid}</h3>
        <p className="kv-auth-status-text">{copy.forgot_subtitle}</p>
        <Link href="/forgot-password" title="Minta link baru" className="kv-btn kv-btn-primary kv-btn-full mt-3" scroll={false}>
          {copy.forgot_submit}
        </Link>
      </div>
    );
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (password !== confirmPassword) {
      await showErrorAlert(copy.login_failed, copy.reset_mismatch);
      return;
    }

    if (password.length < 6) {
      await showErrorAlert(copy.login_failed, copy.reset_too_short);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password })
      });

      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert(copy.login_failed, data.message || copy.reset_fail_msg);
        if (response.status === 410 || response.status === 400) {
           // Token expired or invalid
        }
        return;
      }

      await showSuccessAlert(copy.login_success, copy.reset_success_msg);
      router.push("/login", { scroll: false });
    } catch {
      await showErrorAlert(copy.auth_error, copy.auth_conn_error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="kv-auth-card">
      <div className="kv-auth-logo">
        {useNativeFaviconImage ? (
          <img
            src={faviconSrc}
            alt={`${siteSettings.siteName} Logo`}
            className="kv-auth-logo-mark"
            width={60}
            height={60}
          />
        ) : (
          <Image
            src={faviconSrc}
            alt={`${siteSettings.siteName} Logo`}
            className="kv-auth-logo-mark"
            width={60}
            height={60}
            unoptimized
            priority
          />
        )}
        <h1>{siteSettings.siteName}</h1>
        <p>{copy.reset_subtitle}</p>
      </div>

      <div className="kv-auth-body">
        <div className="kv-auth-form-title">{copy.reset_title}</div>

        <form onSubmit={onSubmit} noValidate>
          <div className="kv-form-group">
            <label className="kv-label" htmlFor="password">
              {copy.reset_password_label}
            </label>
            <div className="kv-input-group">
              <span className="kv-input-group-icon">
                <i className="bi bi-lock-fill" />
              </span>
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                className="kv-input"
                placeholder={copy.reset_password_placeholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button type="button" className="show-pass" onClick={() => setShowPassword((prev) => !prev)}>
                <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} />
              </button>
            </div>
          </div>

          <div className="kv-form-group">
            <label className="kv-label" htmlFor="confirmPassword">
              {copy.reset_password_confirm_label}
            </label>
            <div className="kv-input-group">
              <span className="kv-input-group-icon">
                <i className="bi bi-check-circle-fill" />
              </span>
              <input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                className="kv-input"
                placeholder={copy.reset_password_confirm_placeholder}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            className="kv-btn kv-btn-primary kv-btn-full"
            disabled={submitting}
          >
            {submitting ? copy.login_submitting : copy.reset_submit}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  
  return (
    <div className="kv-auth-page">
      <div className="kv-auth-wrap">
        <Suspense fallback={<div className="kv-auth-card kv-auth-card-loading">{copy.home_loadingUser}</div>}>
          <ResetPasswordForm />
        </Suspense>
        <div className="kv-auth-page-footer">&copy; 2026 {siteSettings.siteName}</div>
      </div>
    </div>
  );
}
