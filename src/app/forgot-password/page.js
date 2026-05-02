"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useRecaptcha } from "@/hooks/useRecaptcha";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy } from "@/lib/ui-copy";
import { showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";

function isExternalUrl(value) {
  const src = String(value || "").trim();
  return src.startsWith("http://") || src.startsWith("https://") || src.startsWith("//");
}

export default function ForgotPasswordPage() {
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  const { getToken } = useRecaptcha();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const faviconSrc = siteSettings.faviconUrl || "/favicon.png";
  const useNativeFaviconImage = isExternalUrl(faviconSrc);

  async function onSubmit(event) {
    event.preventDefault();
    if (!email) return;
    
    setSubmitting(true);
    try {
      const recaptchaToken = await getToken("forgot_password");
      
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          email, 
          recaptchaToken,
          language: siteSettings.language
        })
      });

      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert(copy.auth_error, copy[data.statusKey] || data.message || copy.auth_fail_msg);
        return;
      }

      await showSuccessAlert(copy.forgot_success, copy[data.statusKey] || data.message || copy.forgot_success_msg);
      setEmail("");
    } catch {
      await showErrorAlert(copy.auth_error, copy.auth_conn_error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="kv-auth-page">
      <div className="kv-auth-wrap">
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
            <p>{copy.forgot_subtitle}</p>
          </div>

          <div className="kv-auth-body">
            <div className="kv-auth-form-title">{copy.forgot_title}</div>

            <form onSubmit={onSubmit} noValidate>
              <div className="kv-form-group">
                <label className="kv-label" htmlFor="email">
                  {copy.profile_email}
                </label>
                <div className="kv-input-group">
                  <span className="kv-input-group-icon">
                    <i className="bi bi-envelope-fill" />
                  </span>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    className="kv-input"
                    placeholder={copy.login_emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="kv-btn kv-btn-primary kv-btn-full"
                disabled={submitting}
              >
                {submitting ? copy.login_submitting : copy.forgot_submit}
              </button>
            </form>

            <div className="kv-auth-helper mt-4">
              <Link href="/login" className="kv-auth-inline-link" scroll={false} prefetch={false}>{copy.forgot_back}</Link>
            </div>
          </div>
        </div>

        <div className="kv-auth-page-footer">&copy; 2026 {siteSettings.siteName}</div>
      </div>
    </div>
  );
}
