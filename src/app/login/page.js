"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startAuthentication } from "@simplewebauthn/browser";
import { useEffect, useState } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useRecaptcha } from "@/hooks/useRecaptcha";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy, translate } from "@/lib/ui-copy";
import { containsUnsafeHtml, hasControlCharacters, isValidEmail, normalizeEmailInput } from "@/lib/sanitization";
import { parseRememberedLoginCookieValue, REMEMBERED_LOGIN_COOKIE_NAME } from "@/lib/remembered-login";
import { showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";
import TelegramLoginButton from "@/components/TelegramLoginButton";
import OtpVerificationForm from "@/components/OtpVerificationForm";

function isExternalUrl(value) {
  const src = String(value || "").trim();
  return src.startsWith("http://") || src.startsWith("https://") || src.startsWith("//");
}

function detectOauthProvider(errorCode, explicitProvider = "") {
  const normalizedProvider = String(explicitProvider || "").trim().toLowerCase();
  if (normalizedProvider === "github" || normalizedProvider === "google") {
    return normalizedProvider;
  }

  if (String(errorCode || "").trim().toLowerCase().startsWith("github_")) {
    return "github";
  }
  
  if (String(errorCode || "").trim().toLowerCase().startsWith("google_") || normalizedProvider === "google") {
    return "google";
  }

  return "";
}

function getSocialOauthErrorMessage(copy, errorCode, provider) {
  const normalizedError = String(errorCode || "").trim().toLowerCase();
  if (provider === "google") {
    const copyKey = `oauth_error_${normalizedError}`;
    return copy[copyKey] || copy.oauth_error_google_failed || "Login Google gagal diproses.";
  }

  if (normalizedError === "github_config") {
    return "Konfigurasi GitHub belum lengkap di server.";
  }

  if (normalizedError === "github_denied") {
    return "Akses GitHub dibatalkan sebelum proses login selesai.";
  }

  if (normalizedError === "github_state" || normalizedError === "github_token" || normalizedError === "github_userinfo") {
    return "Verifikasi akun GitHub gagal diproses. Silakan coba lagi.";
  }

  if (normalizedError === "github_failed") {
    return "Login GitHub gagal diproses.";
  }

  return "Login sosial gagal diproses.";
}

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

    return trimmed.slice(target.length);
  }

  return "";
}

function getRememberedProviderLabel(copy, provider) {
  if (provider === "google") {
    return copy.login_provider_google || "Google";
  }

  if (provider === "github") {
    return copy.login_provider_github || "GitHub";
  }

  if (provider === "telegram") {
    return copy.login_provider_telegram || "Telegram";
  }

  if (provider === "fingerprint") {
    return "Fingerprint";
  }

  return copy.login_provider_credentials || "Email";
}

function getRememberedProviderIcon(provider) {
  if (provider === "google") {
    return "bi-google";
  }

  if (provider === "github") {
    return "bi-github";
  }

  if (provider === "telegram") {
    return "bi-telegram";
  }

  if (provider === "fingerprint") {
    return "bi-fingerprint";
  }

  return "bi-envelope-fill";
}

function getRememberedLoginMessage(copy, rememberedLogin) {
  if (!rememberedLogin) {
    return "";
  }

  const providerLabel = getRememberedProviderLabel(copy, rememberedLogin.provider);
  const identifierSuffix = rememberedLogin.identifier ? ` (${rememberedLogin.identifier})` : "";
  return translate(copy, "login_savedMethodText", {
    provider: providerLabel,
    identifier: identifierSuffix
  });
}

function getRememberedLoginBadge(copy, rememberedLogin) {
  if (!rememberedLogin) {
    return "";
  }

  const providerLabel = getRememberedProviderLabel(copy, rememberedLogin.provider);
  if (rememberedLogin.identifier) {
    return `${providerLabel} ${rememberedLogin.identifier}`;
  }

  return providerLabel;
}

function getRememberedLoginButtonLabel(copy, rememberedLogin) {
  if (!rememberedLogin) {
    return "";
  }

  if (rememberedLogin.provider === "credentials" && rememberedLogin.identifier) {
    return translate(copy, "login_continueLast", {
      identifier: rememberedLogin.identifier
    });
  }

  return translate(copy, "login_continueProvider", {
    provider: getRememberedProviderLabel(copy, rememberedLogin.provider)
  });
}

export default function LoginPage() {
  const router = useRouter();
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  const { getToken } = useRecaptcha();
  const [form, setForm] = useState({
    email: "",
    password: "",
    whatsapp: ""
  });
  const [loginMethod, setLoginMethod] = useState("credentials");
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [githubSubmitting, setGithubSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [telegramSubmitting, setTelegramSubmitting] = useState(false);
  const [fingerprintSubmitting, setFingerprintSubmitting] = useState(false);
  const [showResend, setShowResend] = useState(false);
  const [resending, setResending] = useState(false);
  const [oauthError, setOauthError] = useState("");
  const [oauthProvider, setOauthProvider] = useState("google");
  const [rememberedLogin, setRememberedLogin] = useState(null);
  const [otpSessionId, setOtpSessionId] = useState("");
  const [otpEmail, setOtpEmail] = useState("");
  const [otpExpiresAt, setOtpExpiresAt] = useState(0);
  const [otpMethod, setOtpMethod] = useState("");
  const [telegramUser, setTelegramUser] = useState("");
  const [showOtpVerification, setShowOtpVerification] = useState(false);
  const { user, isLoading: checkingSession, error: sessionError } = useCurrentUser({
    retry: false
  });
  const faviconSrc = siteSettings.faviconUrl || "/favicon.png";
  const useNativeFaviconImage = isExternalUrl(faviconSrc);
  const rememberedLoginDisabled = rememberedLogin?.provider === "telegram" && !siteSettings.telegramUsername;
  const rememberedLoginMessage = getRememberedLoginMessage(copy, rememberedLogin);
  const rememberedLoginBadge = getRememberedLoginBadge(copy, rememberedLogin);
  const rememberedLoginButtonLabel = getRememberedLoginButtonLabel(copy, rememberedLogin);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    setOauthError(params.get("oauth_error") || "");
    setOauthProvider(detectOauthProvider(params.get("oauth_error"), params.get("oauth_provider")));

    const otpSession = params.get("otp_session");
    const otpEmailParam = params.get("otp_email");
    const otpProviderParam = params.get("oauth_provider");
    const otpExpiresAtParam = params.get("otp_expires_at");
    
    if (otpSession && otpEmailParam) {
      setOtpSessionId(otpSession);
      setOtpEmail(normalizeEmailInput(otpEmailParam));
      setOtpMethod(otpProviderParam || "google");
      setOtpExpiresAt(Number(otpExpiresAtParam) || 0);
      setShowOtpVerification(true);
      window.history.replaceState({}, document.title, "/login");
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const remembered = parseRememberedLoginCookieValue(readCookie(REMEMBERED_LOGIN_COOKIE_NAME));
    setRememberedLogin(remembered);

    const canAutofillEmail = (remembered?.provider === "credentials" || remembered?.provider === "fingerprint") && remembered.identifier && remembered.identifier.includes("@");
    if (canAutofillEmail) {
      setForm((prev) => (prev.email ? prev : { ...prev, email: remembered.identifier }));
    }
  }, []);

  useEffect(() => {
    if (checkingSession) {
      return;
    }

    if (Number(sessionError?.status || 0) === 403) {
      router.replace("/403");
      return;
    }

    if (user) {
      const target = user.role === "admin" ? "/admin" : "/dashboard";
      router.replace(target, { scroll: false });
    }
  }, [checkingSession, router, sessionError, user]);

  useEffect(() => {
    if (checkingSession) {
      return;
    }

    if (!oauthError) {
      return;
    }

    const provider = detectOauthProvider(oauthError, oauthProvider);
    const message = getSocialOauthErrorMessage(copy, oauthError, provider);

    const providerName = provider === "github" ? "GitHub" : "Google";
    const title = translate(copy, "login_failed_with_provider", { provider: providerName }) || `Login ${providerName} gagal`;
    showErrorAlert(title, message).finally(() => {
      router.replace("/login", { scroll: false });
    });
  }, [checkingSession, copy, oauthError, oauthProvider, router]);

  if (checkingSession) {
    return (
      <div className="kv-auth-page">
        <div className="kv-auth-wrap">
          <div className="kv-auth-card">
            <div className="kv-auth-body">
              <div className="kv-empty-state">{copy.home_loadingUser || "Memuat..."}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function onChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({
      ...prev,
      [name]: value
    }));
  }

  async function onSubmit(event) {
    event.preventDefault();

    const email = normalizeEmailInput(form.email);
    if (!email || hasControlCharacters(form.email) || containsUnsafeHtml(form.email) || !isValidEmail(email)) {
      await showErrorAlert(copy.validation_error || "Validasi", "Format email tidak valid.");
      return;
    }

    if (!form.password || form.password.length > 256 || hasControlCharacters(form.password)) {
      await showErrorAlert(copy.validation_error || "Validasi", "Email dan password wajib diisi dengan benar.");
      return;
    }

    setSubmitting(true);

    try {
      const recaptchaToken = await getToken("login");
      
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email,
          password: form.password,
          recaptchaToken,
          language: siteSettings.language
        })
      });

      const data = await response.json();
      if (!response.ok) {
        if (data.requireVerification) {
          setShowResend(true);
        }
        await showErrorAlert(copy.login_failed, data.message || copy.login_failed_msg);
        return;
      }

      if (data.requiresOtpVerification && data.otpSession) {
        setOtpSessionId(data.otpSession);
        setOtpEmail(data.otpEmail || "");
        setOtpMethod(data.otpMethod || "email");
        setOtpExpiresAt(data.otpExpiresAt || 0);
        
        const telIdentifier = data.user?.connectedAccounts?.telegram?.identifier;
        if (telIdentifier) setTelegramUser(telIdentifier);

        setShowOtpVerification(true);
        await showSuccessAlert(copy.login_verify_otp || "Verifikasi OTP", data.message || "OTP telah dikirim. Silakan verifikasi untuk melanjutkan.");
        return;
      }

      await showSuccessAlert(copy.login_success, copy.login_success_msg);
      window.dispatchEvent(new Event("auth-changed"));
      const target = data.user?.role === "admin" ? "/admin" : "/dashboard";
      router.push(target, { scroll: false });
      router.refresh();
    } catch {
      await showErrorAlert(copy.auth_error, copy.auth_fail_msg);
    } finally {
      setSubmitting(false);
    }
  }
  async function onWhatsAppSubmit(event) {
    event.preventDefault();

    const rawWa = form.whatsapp || "";
    let cleaned = rawWa.trim().replace(/\D/g, "");
    if (cleaned.startsWith("0")) {
      cleaned = "62" + cleaned.slice(1);
    } else if (cleaned.startsWith("8")) {
      cleaned = "628" + cleaned.slice(1);
    }

    if (!cleaned || cleaned.length < 8 || cleaned.length > 15) {
      await showErrorAlert(copy.validation_error || "Validasi", "Nomor WhatsApp tidak valid. Gunakan format seperti 08123456789.");
      return;
    }

    setSubmitting(true);
    try {
      const recaptchaToken = await getToken("login");
      const response = await fetch("/api/auth/login-wa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          whatsapp: cleaned,
          recaptchaToken,
          language: siteSettings.language
        })
      });

      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert(copy.login_failed || "Login Gagal", data.message || "Gagal masuk menggunakan WhatsApp.");
        return;
      }

      if (data.requiresOtpVerification && data.otpSession) {
        setOtpSessionId(data.otpSession);
        setOtpEmail(data.user?.whatsapp || cleaned);
        setOtpMethod("whatsapp");
        setOtpExpiresAt(data.otpExpiresAt || 0);

        setShowOtpVerification(true);
        await showSuccessAlert(copy.login_verify_otp || "Verifikasi OTP", data.message || "OTP telah dikirim ke WhatsApp Anda.");
      }
    } catch (err) {
      console.error(err);
      await showErrorAlert(copy.auth_error || "Kesalahan", "Gagal menghubungi server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    const email = normalizeEmailInput(form.email);
    if (!email || hasControlCharacters(form.email) || containsUnsafeHtml(form.email) || !isValidEmail(email)) {
      await showErrorAlert(copy.validation_error || "Validasi", copy.enter_email_first || "Silakan masukkan email Anda terlebih dahulu.");
      return;
    }

    setResending(true);
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          email,
          language: siteSettings.language
        })
      });

      const data = await response.json();
      if (response.ok) {
        await showSuccessAlert(copy.success || "Berhasil", data.message || copy.verification_sent || "Link verifikasi telah dikirim.");
        setShowResend(false);
      } else {
        await showErrorAlert(copy.failed || "Gagal", data.message || copy.verification_failed || "Gagal mengirim ulang verifikasi.");
      }
    } catch {
      await showErrorAlert(copy.auth_error || "Terjadi kesalahan", copy.auth_conn_error || "Koneksi ke server terputus.");
    } finally {
      setResending(false);
    }
  }

  function onGoogleLogin() {
    setGoogleSubmitting(true);
    window.location.href = "/api/auth/google?intent=login";
  }

  function onGithubLogin() {
    setGithubSubmitting(true);
    window.location.href = "/api/auth/github?intent=login";
  }

  function handleRememberedLogin() {
    if (!rememberedLogin) {
      return;
    }

    if (rememberedLogin.provider === "google") {
      onGoogleLogin();
      return;
    }

    if (rememberedLogin.provider === "github") {
      onGithubLogin();
      return;
    }

    if (rememberedLogin.provider === "credentials") {
      if (rememberedLogin.identifier && rememberedLogin.identifier.includes("@")) {
        setForm((prev) => ({
          ...prev,
          email: rememberedLogin.identifier
        }));
      }

      const passwordInput = document.getElementById("password");
      if (passwordInput && typeof passwordInput.focus === "function") {
        passwordInput.focus();
      }
      return;
    }

    if (rememberedLogin.provider === "fingerprint") {
      handleFingerprintLogin();
      return;
    }

    if (rememberedLogin.provider === "telegram") {
      showSuccessAlert("Masuk dengan Telegram", "Silakan klik tombol Telegram Login di bagian bawah halaman ini untuk melanjutkan.");
      return;
    }
  }

  
  async function handleFingerprintLogin() {
    setFingerprintSubmitting(true);
    try {
      const email = normalizeEmailInput(form.email);
      if (form.email && (hasControlCharacters(form.email) || containsUnsafeHtml(form.email) || !isValidEmail(email))) {
        throw new Error("Format email tidak valid.");
      }

      const optionsResponse = await fetch("/api/auth/webauthn/login/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      if (!optionsResponse.ok) {
        throw new Error(copy.auth_fail_msg || "Gagal mengambil opsi login fingerprint.");
      }

      const options = await optionsResponse.json();
      const authResponse = await startAuthentication({ optionsJSON: options });

      const verifyResponse = await fetch("/api/auth/webauthn/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...authResponse,
          expectedChallenge: options.challenge
        }),
      });

      const data = await verifyResponse.json();
      if (!verifyResponse.ok) {
        throw new Error(data.message || copy.auth_fail_msg || "Gagal verifikasi fingerprint.");
      }

      await showSuccessAlert(copy.login_success || "Login Berhasil", copy.login_success_msg || "Selamat datang kembali!");
      window.dispatchEvent(new Event("auth-changed"));
      router.push(data.user?.role === "admin" ? "/admin" : "/dashboard", { scroll: false });
    } catch (error) {
      console.error("Fingerprint Login Error:", error);
      if (error.name === "AbortError" || error.name === "NotAllowedError") {
        return;
      }
      
      let errorMessage = error.message || (copy.auth_fail_msg || "Pastikan sidik jari Anda sudah terdaftar.");
      if (errorMessage.includes("timed out or was not allowed")) {
        errorMessage = copy.auth_fail_msg || "Pastikan sidik jari Anda sudah terdaftar.";
      }
      await showErrorAlert(copy.login_failed || "Gagal Login Fingerprint", errorMessage);
    } finally {
      setFingerprintSubmitting(false);
    }
  }

  async function onTelegramAuth(user) {
    setTelegramSubmitting(true);
    try {
      const response = await fetch("/api/auth/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(user)
      });
      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert(copy.login_failed || "Login Telegram gagal", data.message || copy.auth_conn_error || "Gagal memproses data Telegram.");
        return;
      }

      if (data.requiresOtpVerification && data.otpSession) {
        setOtpSessionId(data.otpSession);
        setOtpEmail(data.otpEmail || "");
        setOtpMethod("telegram");
        setOtpExpiresAt(data.otpExpiresAt || 0);

        const telIdentifier = data.user?.connectedAccounts?.telegram?.identifier;
        if (telIdentifier) setTelegramUser(telIdentifier);

        setShowOtpVerification(true);
        await showSuccessAlert(copy.login_verify_otp || "Verifikasi OTP", data.message || "OTP telah dikirim. Silakan verifikasi untuk melanjutkan.");
        return;
      }

      await showSuccessAlert(copy.login_success || "Login berhasil", copy.login_success_msg || "Selamat datang kembali!");
      window.dispatchEvent(new Event("auth-changed"));
      router.push(data.user?.role === "admin" ? "/admin" : "/dashboard", { scroll: false });
    } catch {
      await showErrorAlert(copy.auth_error, copy.auth_conn_error);
    } finally {
      setTelegramSubmitting(false);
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
                loading="eager"
                decoding="async"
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
            <p>{copy.login_intro}</p>
          </div>

          <div className="kv-auth-body">
            {showOtpVerification ? (
              <OtpVerificationForm
                sessionId={otpSessionId}
                email={otpEmail}
                expiresAt={otpExpiresAt}
                otpMethod={otpMethod}
                telegramUser={telegramUser}
                copy={copy}
                onSuccess={(user) => {
                  setShowOtpVerification(false);
                  router.push(user?.role === "admin" ? "/admin" : "/dashboard", { scroll: false });
                }}
                onCancel={() => {
                  setShowOtpVerification(false);
                  setOtpSessionId("");
                  setOtpEmail("");
                  setOtpMethod("");
                }}
                onExpiresAtUpdate={setOtpExpiresAt}
              />
            ) : (
              <>
            <div className="kv-auth-form-title">{copy.login_title}</div>

            <div className="kv-auth-remember">
              <div className="kv-auth-remember-head">
                <div className="kv-auth-remember-title">
                  <i className={`bi ${rememberedLogin ? getRememberedProviderIcon(rememberedLogin.provider) : "bi-box-arrow-in-right"}`} />
                  <span>{copy.login_savedMethodTitle || "Masuk lebih cepat"}</span>
                </div>
                {rememberedLogin && <div className="kv-auth-remember-badge">{rememberedLoginBadge}</div>}
              </div>
              <p className="kv-auth-remember-subtitle">{copy.login_savedMethodSubtitle || "Masuk dengan akun yang terakhir dipakai."}</p>
              {rememberedLogin ? (
                <>
                  <p className="kv-auth-remember-text">{rememberedLoginMessage}</p>
                  <button
                    type="button"
                    className="kv-btn kv-btn-outline kv-btn-full"
                    disabled={rememberedLoginDisabled || submitting || googleSubmitting || githubSubmitting || telegramSubmitting || fingerprintSubmitting}
                    onClick={handleRememberedLogin}
                  >
                    {rememberedLoginButtonLabel}
                  </button>
                  {rememberedLogin.provider === "telegram" && (
                    <p className="kv-auth-remember-note">{copy.login_telegram_continue_hint || "Gunakan tombol Telegram di bawah untuk melanjutkan login."}</p>
                  )}
                </>
              ) : (
                <p className="kv-auth-remember-text m-0">{copy.login_savedMethodEmpty || "Belum ada akun tersimpan di browser ini. Pilih metode login di bawah."}</p>
              )}
            </div>

            
            <div className="kv-login-tabs mb-4" style={{
              display: "flex",
              borderBottom: "1px solid #dee2e6",
              marginBottom: "20px"
            }}>
              <button
                type="button"
                className="kv-login-tab-btn py-2 px-3 fw-bold"
                style={{
                  border: "none",
                  background: "none",
                  borderBottom: loginMethod === "credentials" ? "3px solid " + (siteSettings.themeColor || "#10b981") : "none",
                  color: loginMethod === "credentials" ? "var(--text)" : "var(--muted)",
                  flex: 1,
                  textAlign: "center",
                  cursor: "pointer"
                }}
                onClick={() => setLoginMethod("credentials")}
              >
                <i className="bi bi-envelope me-2"></i>Email & Password
              </button>
              <button
                type="button"
                className="kv-login-tab-btn py-2 px-3 fw-bold"
                style={{
                  border: "none",
                  background: "none",
                  borderBottom: loginMethod === "whatsapp" ? "3px solid " + (siteSettings.themeColor || "#10b981") : "none",
                  color: loginMethod === "whatsapp" ? "var(--text)" : "var(--muted)",
                  flex: 1,
                  textAlign: "center",
                  cursor: "pointer"
                }}
                onClick={() => setLoginMethod("whatsapp")}
              >
                <i className="bi bi-whatsapp me-2"></i>WhatsApp OTP
              </button>
            </div>
    
            {loginMethod === "credentials" ? (
              <form onSubmit={onSubmit} noValidate>
                            <div className="kv-form-group">
                              <label className="kv-label" htmlFor="email">
                                {copy.login_email}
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
                                  value={form.email}
                                  onChange={onChange}
                                  autoComplete="email"
                                  autoCapitalize="none"
                                  spellCheck={false}
                                  maxLength={255}
                                  required
                                />
                              </div>
                            </div>
              
                            <div className="kv-form-group">
                              <label className="kv-label" htmlFor="password">
                                {copy.login_password}
                              </label>
                              <div className="kv-input-group">
                                <span className="kv-input-group-icon">
                                  <i className="bi bi-lock-fill" />
                                </span>
                                <input
                                  id="password"
                                  name="password"
                                  type={showPassword ? "text" : "password"}
                                  className="kv-input"
                                  placeholder={copy.login_passwordPlaceholder}
                                  value={form.password}
                                  onChange={onChange}
                                  autoComplete="current-password"
                                  maxLength={256}
                                  required
                                />
                                <button type="button" className="show-pass" onClick={() => setShowPassword((prev) => !prev)}>
                                  <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} />
                                </button>
                              </div>
                            </div>
              
                            <div className="kv-auth-inline-row">
                              <div className="kv-helper-text m-0">{copy.login_helper}</div>
                              <Link href="/forgot-password" title={copy.forgot_title} className="kv-auth-inline-link" scroll={false} prefetch={false}>
                                {copy.forgot_title}?
                              </Link>
                            </div>
              
                            <button
                              type="submit"
                              className="kv-btn kv-btn-primary kv-btn-full"
                              disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting}
                            >
                              {submitting ? copy.login_submitting : copy.login_submit}
                            </button>
              
                            {showResend && (
                              <div className="mt-3 text-center">
                                 <button 
                                   type="button" 
                                   className="btn btn-link text-primary p-0 text-decoration-none small fw-bold"
                                   onClick={handleResendVerification}
                                   disabled={resending}
                                 >
                                   {resending ? "Mengirim ulang..." : "Kirim ulang link verifikasi ke email saya"}
                                 </button>
                              </div>
                            )}
                          </form>
            ) : (
              <form onSubmit={onWhatsAppSubmit} noValidate>
                <div className="kv-form-group">
                  <label className="kv-label" htmlFor="whatsapp">
                    Nomor WhatsApp
                  </label>
                  <div className="kv-input-group">
                    <span className="kv-input-group-icon">
                      <i className="bi bi-whatsapp" />
                    </span>
                    <input
                      id="whatsapp"
                      name="whatsapp"
                      type="tel"
                      className="kv-input"
                      placeholder="Contoh: 08123456789"
                      value={form.whatsapp}
                      onChange={onChange}
                      autoComplete="tel"
                      maxLength={15}
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="kv-btn kv-btn-primary kv-btn-full"
                  disabled={submitting}
                >
                  {submitting ? "Mengirim OTP..." : "Kirim OTP via WhatsApp"}
                </button>
              </form>
            )}
    

            <div className="kv-auth-divider">
              <span>{copy.login_or}</span>
            </div>

            {loginMethod === "credentials" && (
              <button
                type="button"
                className="kv-btn kv-btn-full mb-2 d-flex align-items-center justify-content-center gap-2"
                style={{ backgroundColor: "#25d366", color: "white", border: "none" }}
                disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting || fingerprintSubmitting}
                onClick={() => setLoginMethod("whatsapp")}
              >
                <i className="bi bi-whatsapp" />
                Masuk dengan WhatsApp OTP
              </button>
            )}

            
            <button
              type="button"
              className="kv-btn kv-btn-outline kv-btn-full mb-2 d-flex align-items-center justify-content-center gap-2"
              style={{ backgroundColor: "#f8f9fa", border: "1px solid #dee2e6", color: "#212529" }}
              disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting || fingerprintSubmitting}
              onClick={handleFingerprintLogin}
            >
              <img src="/login-history/fingerprint.webp" alt="Fingerprint" style={{ width: "20px", height: "20px" }} />
              {fingerprintSubmitting ? (copy.login_submitting || "Memproses...") : (copy.login_fingerprint || "Login dengan Fingerprint")}
            </button>

            <button
              type="button"
              className="kv-btn kv-btn-google kv-btn-full mb-2"
              disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting}
              onClick={onGoogleLogin}
            >
              <i className="bi bi-google" />
              {googleSubmitting ? copy.login_google_loading : copy.login_google}
            </button>

            <button
              type="button"
              className="kv-btn kv-btn-github kv-btn-full mb-2"
              disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting}
              onClick={onGithubLogin}
            >
              <i className="bi bi-github" />
              {githubSubmitting ? copy.login_github_loading : copy.login_github}
            </button>

            {siteSettings.telegramUsername && (
              <div className="kv-auth-social-wrap">
                 <TelegramLoginButton 
                   botUsername={siteSettings.telegramUsername} 
                   onAuth={onTelegramAuth} 
                   disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting} 
                 />
              </div>
            )}

            <div className="kv-auth-helper">
              {copy.login_noAccount} <Link href="/register" scroll={false} prefetch={false}>{copy.login_registerNow}</Link>
            </div>
              </>
            )}
          </div>
        </div>

        <div className="kv-auth-page-footer">&copy; 2026 {siteSettings.siteName}</div>
      </div>
      {siteSettings.waPairingNumber && (
        <a
          href={`https://wa.me/${siteSettings.waPairingNumber.replace(/\D/g, "")}`}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            position: "fixed",
            bottom: "20px",
            right: "20px",
            width: "60px",
            height: "60px",
            backgroundColor: "#25d366",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 4px 10px rgba(0,0,0,0.3)",
            color: "white",
            fontSize: "30px",
            zIndex: 9999,
            transition: "all 0.3s ease"
          }}
          className="whatsapp-float-btn"
          title="Hubungi WhatsApp Bot"
        >
          <i className="bi bi-whatsapp"></i>
        </a>
      )}
    </div>
  );
}
