"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useRecaptcha } from "@/hooks/useRecaptcha";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy, translate } from "@/lib/ui-copy";
import {
  containsUnsafeHtml,
  hasControlCharacters,
  isStrongPassword,
  isValidDisplayName,
  isValidEmail,
  normalizeDisplayNameInput,
  normalizeEmailInput
} from "@/lib/sanitization";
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

  return String(errorCode || "").trim().toLowerCase().startsWith("github_") ? "github" : "google";
}

function getSocialOauthErrorMessage(copy, errorCode, provider) {
  const normalizedError = String(errorCode || "").trim().toLowerCase();
  if (provider === "google") {
    const copyKey = `oauth_error_${normalizedError}`;
    return copy[copyKey] || copy.oauth_error_google_failed || "Register Google gagal diproses.";
  }

  if (normalizedError === "github_config") {
    return "Konfigurasi GitHub belum lengkap di server.";
  }

  if (normalizedError === "github_denied") {
    return "Akses GitHub dibatalkan sebelum proses daftar/login selesai.";
  }

  if (normalizedError === "github_state" || normalizedError === "github_token" || normalizedError === "github_userinfo") {
    return "Verifikasi akun GitHub gagal diproses. Silakan coba lagi.";
  }

  if (normalizedError === "github_failed") {
    return "Register GitHub gagal diproses.";
  }

  return "Register sosial gagal diproses.";
}

export default function RegisterPage() {
  const router = useRouter();
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  const { getToken } = useRecaptcha();
  const [form, setForm] = useState({
    name: "",
    email: "",
    whatsapp: "",
    password: "",
    referralCode: ""
  });
  const [registerMethod, setRegisterMethod] = useState("credentials"); // "credentials" or "whatsapp"
  const [showOtpVerification, setShowOtpVerification] = useState(false);
  const [otpSessionId, setOtpSessionId] = useState("");
  const [otpEmail, setOtpEmail] = useState("");
  const [otpExpiresAt, setOtpExpiresAt] = useState(0);
  const [otpMethod, setOtpMethod] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [githubSubmitting, setGithubSubmitting] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [telegramSubmitting, setTelegramSubmitting] = useState(false);
  const [oauthError, setOauthError] = useState("");
  const [oauthProvider, setOauthProvider] = useState("google");
  const [errors, setErrors] = useState({
    name: "",
    email: "",
    whatsapp: "",
    password: "",
    confirmPassword: "",
    referralCode: "",
    agreeTerms: ""
  });
  const { user, isLoading: checkingSession, error: sessionError } = useCurrentUser({
    retry: false
  });
  const faviconSrc = siteSettings.faviconUrl || "/favicon.png";
  const useNativeFaviconImage = isExternalUrl(faviconSrc);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    setOauthError(params.get("oauth_error") || "");
    setOauthProvider(detectOauthProvider(params.get("oauth_error"), params.get("oauth_provider")));
    const referralCode = String(params.get("ref") || params.get("referral") || params.get("kode") || "")
      .trim()
      .toUpperCase();
    if (referralCode) {
      setForm((prev) => ({
        ...prev,
        referralCode
      }));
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
    const title = translate(copy, "register_failed_with_provider", { provider: providerName }) || `Register ${providerName} gagal`;
    showErrorAlert(title, message).finally(() => {
      router.replace("/register", { scroll: false });
    });
  }, [checkingSession, copy, oauthError, oauthProvider, router]);

  if (checkingSession) {
    return (
      <div className="kv-auth-page">
        <div className="kv-auth-wrap kv-auth-wrap-wide">
          <div className="kv-auth-card kv-auth-card-wide">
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
    // Clear error untuk field ini ketika user mulai typing
    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: ""
      }));
    }
  }

  function validateForm() {
    const sanitizedForm = {
      name: normalizeDisplayNameInput(form.name),
      email: normalizeEmailInput(form.email),
      password: form.password,
      referralCode: String(form.referralCode || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24)
    };
    const newErrors = {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      referralCode: "",
      agreeTerms: ""
    };

    // Validasi Nama
    if (!sanitizedForm.name) {
      newErrors.name = "Nama harus diisi";
    } else if (sanitizedForm.name.length < 3) {
      newErrors.name = "Nama minimal 3 karakter";
    } else if (hasControlCharacters(form.name) || containsUnsafeHtml(form.name) || !isValidDisplayName(sanitizedForm.name)) {
      newErrors.name = "Nama mengandung karakter yang tidak aman";
    }

    // Validasi Email
    if (!sanitizedForm.email) {
      newErrors.email = "Email harus diisi";
    } else if (hasControlCharacters(form.email) || containsUnsafeHtml(form.email) || !isValidEmail(sanitizedForm.email)) {
      newErrors.email = "Format email tidak valid";
    }

    // Validasi Password
    if (!sanitizedForm.password) {
      newErrors.password = "Password harus diisi";
    } else if (!isStrongPassword(sanitizedForm.password)) {
      newErrors.password = "Password harus 8-72 karakter, mengandung huruf besar, huruf kecil, dan angka";
    }

    // Validasi Konfirmasi Password
    if (!confirmPassword || confirmPassword === "") {
      newErrors.confirmPassword = "Konfirmasi password harus diisi";
    } else if (sanitizedForm.password !== confirmPassword) {
      newErrors.confirmPassword = "Konfirmasi password belum sama";
    }

    // Validasi Terms
    if (!agreeTerms) {
      newErrors.agreeTerms = "Kamu harus menyetujui syarat dan kebijakan";
    }

    if (form.referralCode && !sanitizedForm.referralCode) {
      newErrors.referralCode = "Kode referral hanya boleh berisi huruf dan angka";
    }

    setErrors(newErrors);
    return {
      isValid: Object.values(newErrors).every((error) => error === ""),
      sanitizedForm
    };
  }

  function validateWhatsAppForm() {
    const rawWa = form.whatsapp || "";
    let cleaned = rawWa.trim().replace(/\D/g, "");
    if (cleaned.startsWith("0")) {
      cleaned = "62" + cleaned.slice(1);
    } else if (cleaned.startsWith("8")) {
      cleaned = "628" + cleaned.slice(1);
    }

    const sanitizedForm = {
      name: normalizeDisplayNameInput(form.name),
      whatsapp: cleaned,
      password: form.password,
      referralCode: String(form.referralCode || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24)
    };

    const newErrors = {
      name: "",
      whatsapp: "",
      password: "",
      confirmPassword: "",
      referralCode: "",
      agreeTerms: ""
    };

    if (!sanitizedForm.name) {
      newErrors.name = "Nama harus diisi";
    } else if (sanitizedForm.name.length < 3) {
      newErrors.name = "Nama minimal 3 karakter";
    } else if (hasControlCharacters(form.name) || containsUnsafeHtml(form.name) || !isValidDisplayName(sanitizedForm.name)) {
      newErrors.name = "Nama mengandung karakter yang tidak aman";
    }

    if (!sanitizedForm.whatsapp || sanitizedForm.whatsapp.length < 8 || sanitizedForm.whatsapp.length > 15) {
      newErrors.whatsapp = "Nomor WhatsApp tidak valid";
    }

    if (!sanitizedForm.password) {
      newErrors.password = "Password harus diisi";
    } else if (!isStrongPassword(sanitizedForm.password)) {
      newErrors.password = "Password harus 8-72 karakter, mengandung huruf besar, huruf kecil, dan angka";
    }

    if (!confirmPassword || confirmPassword === "") {
      newErrors.confirmPassword = "Konfirmasi password harus diisi";
    } else if (sanitizedForm.password !== confirmPassword) {
      newErrors.confirmPassword = "Konfirmasi password belum sama";
    }

    if (!agreeTerms) {
      newErrors.agreeTerms = "Kamu harus menyetujui syarat dan kebijakan";
    }

    setErrors((prev) => ({ ...prev, ...newErrors }));

    return {
      isValid: Object.values(newErrors).every((error) => error === ""),
      sanitizedForm
    };
  }

  async function onWhatsAppRegisterSubmit(event) {
    event.preventDefault();

    const validation = validateWhatsAppForm();
    if (!validation.isValid) {
      await showErrorAlert(
        copy.validation_failed || "Validasi gagal",
        "Silakan periksa kembali data yang Anda masukkan dan pastikan semua field sudah diisi dengan benar."
      );
      return;
    }

    setSubmitting(true);
    try {
      const recaptchaToken = await getToken("register");
      const response = await fetch("/api/auth/register-wa", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ...validation.sanitizedForm,
          recaptchaToken,
          language: siteSettings.language
        })
      });

      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert(copy.register_failed || "Register gagal", data.message || "Gagal melakukan registrasi.");
        return;
      }

      if (data.requiresOtpVerification && data.otpSession) {
        setOtpSessionId(data.otpSession);
        setOtpEmail(validation.sanitizedForm.whatsapp);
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

  async function onSubmit(event) {
    event.preventDefault();
    
    // Validate form first
    const validation = validateForm();
    if (!validation.isValid) {
      await showErrorAlert(
        copy.validation_failed || "Validasi gagal",
        "Silakan periksa kembali data yang Anda masukkan dan pastikan semua field sudah diisi dengan benar."
      );
      return;
    }

    setSubmitting(true);

    try {
      const recaptchaToken = await getToken("register");
      
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ...validation.sanitizedForm,
          recaptchaToken,
          language: siteSettings.language
        })
      });

      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert(copy.register_failed || "Register gagal", data.message || copy.auth_fail_msg || "Akun tidak bisa dibuat.");
        return;
      }

      if (data.requireVerification) {
        await showSuccessAlert(copy.verification_required || "Verifikasi Diperlukan", data.message || copy.verification_sent || "Silakan cek email Anda untuk memverifikasi akun.");
        router.push("/login", { scroll: false });
        return;
      }

      await showSuccessAlert(copy.register_success || "Register berhasil", copy.register_success_msg || "Akun berhasil dibuat. Mengarahkan...");
      window.dispatchEvent(new Event("auth-changed"));
      router.push("/dashboard", { scroll: false });
      router.refresh();
    } catch {
      await showErrorAlert(copy.auth_error || "Terjadi kesalahan", copy.auth_fail_msg || "Terjadi kesalahan saat register.");
    } finally {
      setSubmitting(false);
    }
  }

  function onGoogleRegister() {
    setGoogleSubmitting(true);
    window.location.href = "/api/auth/google?intent=register";
  }

  function onGithubRegister() {
    setGithubSubmitting(true);
    window.location.href = "/api/auth/github?intent=register";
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
        await showErrorAlert(copy.auth_fail_title || "Daftar/Login Telegram Gagal", data.message || copy.auth_conn_error || "Gagal memproses data Telegram.");
        return;
      }
      await showSuccessAlert(copy.success || "Berhasil", copy.account_linked || "Akun berhasil dihubungkan.");
      window.dispatchEvent(new Event("auth-changed"));
      router.push("/dashboard", { scroll: false });
    } catch {
      await showErrorAlert(copy.auth_error || "Terjadi kesalahan", copy.auth_conn_error || "Koneksi ke server terputus.");
    } finally {
      setTelegramSubmitting(false);
    }
  }

  return (
    <div className="kv-auth-page">
      <div className="kv-auth-wrap kv-auth-wrap-wide">
        <div className="kv-auth-card kv-auth-card-wide">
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
            <p>{copy.register_intro}</p>
          </div>

          <div className="kv-auth-body">
            {showOtpVerification ? (
              <OtpVerificationForm
                sessionId={otpSessionId}
                email={otpEmail}
                expiresAt={otpExpiresAt}
                otpMethod={otpMethod}
                telegramUser=""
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
                
                            <div className="kv-auth-form-title">{copy.register_title}</div>
                
                            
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
                                  borderBottom: registerMethod === "credentials" ? "3px solid " + (siteSettings.themeColor || "#10b981") : "none",
                                  color: registerMethod === "credentials" ? "var(--text)" : "var(--muted)",
                                  flex: 1,
                                  textAlign: "center",
                                  cursor: "pointer"
                                }}
                                onClick={() => setRegisterMethod("credentials")}
                              >
                                <i className="bi bi-envelope me-2"></i>Daftar dengan Email
                              </button>
                              <button
                                type="button"
                                className="kv-login-tab-btn py-2 px-3 fw-bold"
                                style={{
                                  border: "none",
                                  background: "none",
                                  borderBottom: registerMethod === "whatsapp" ? "3px solid " + (siteSettings.themeColor || "#10b981") : "none",
                                  color: registerMethod === "whatsapp" ? "var(--text)" : "var(--muted)",
                                  flex: 1,
                                  textAlign: "center",
                                  cursor: "pointer"
                                }}
                                onClick={() => setRegisterMethod("whatsapp")}
                              >
                                <i className="bi bi-whatsapp me-2"></i>Daftar dengan WhatsApp
                              </button>
                            </div>
                        
                              {registerMethod === "credentials" ? (
                                <form onSubmit={onSubmit} noValidate>
                                              <div className="kv-row-2">
                                                <div className="kv-form-group">
                                                  <label className="kv-label" htmlFor="name">
                                                    {copy.register_name}
                                                  </label>
                                                  <div className="kv-input-group">
                                                    <span className="kv-input-group-icon">
                                                      <i className="bi bi-person-fill" />
                                                    </span>
                                                    <input
                                                      id="name"
                                                      name="name"
                                                      type="text"
                                                      className={`kv-input ${errors.name ? "is-invalid border-danger" : ""}`}
                                                      placeholder={copy.register_namePlaceholder}
                                                      value={form.name}
                                                      onChange={onChange}
                                                      autoComplete="name"
                                                      maxLength={100}
                                                      required
                                                    />
                                                  </div>
                                                  {errors.name && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.name}</small>}
                                                </div>
                                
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
                                                      className={`kv-input ${errors.email ? "is-invalid border-danger" : ""}`}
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
                                                  {errors.email && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.email}</small>}
                                                </div>
                                              </div>
                                
                                              <div className="kv-row-2">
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
                                                      className={`kv-input ${errors.password ? "is-invalid border-danger" : ""}`}
                                                      placeholder={copy.reset_password_placeholder}
                                                      value={form.password}
                                                      onChange={onChange}
                                                      autoComplete="new-password"
                                                      maxLength={72}
                                                      required
                                                    />
                                                    <button type="button" className="show-pass" onClick={() => setShowPassword((prev) => !prev)}>
                                                      <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} />
                                                    </button>
                                                  </div>
                                                  {errors.password && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.password}</small>}
                                                </div>
                                
                                                <div className="kv-form-group">
                                                  <label className="kv-label" htmlFor="confirmPassword">
                                                    {copy.register_confirm}
                                                  </label>
                                                  <div className="kv-input-group">
                                                    <span className="kv-input-group-icon">
                                                      <i className="bi bi-shield-lock-fill" />
                                                    </span>
                                                    <input
                                                      id="confirmPassword"
                                                      type={showConfirmPassword ? "text" : "password"}
                                                      className={`kv-input ${errors.confirmPassword ? "is-invalid border-danger" : ""}`}
                                                      placeholder={copy.reset_password_confirm_placeholder}
                                                      value={confirmPassword}
                                                      onChange={(event) => {
                                                        setConfirmPassword(event.target.value);
                                                        if (errors.confirmPassword) {
                                                          setErrors((prev) => ({
                                                            ...prev,
                                                            confirmPassword: ""
                                                          }));
                                                        }
                                                      }}
                                                      autoComplete="new-password"
                                                      maxLength={72}
                                                      required
                                                    />
                                                    <button
                                                      type="button"
                                                      className="show-pass"
                                                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                                                    >
                                                      <i className={`bi ${showConfirmPassword ? "bi-eye-slash" : "bi-eye"}`} />
                                                    </button>
                                                  </div>
                                                  {errors.confirmPassword && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.confirmPassword}</small>}
                                                </div>
                                              </div>
                                
                                              <div className="kv-form-group">
                                                <label className="kv-label" htmlFor="referralCode">
                                                  Kode Referral <span className="text-muted fw-normal">(opsional)</span>
                                                </label>
                                                <div className="kv-input-group">
                                                  <span className="kv-input-group-icon">
                                                    <i className="bi bi-gift-fill" />
                                                  </span>
                                                  <input
                                                    id="referralCode"
                                                    name="referralCode"
                                                    type="text"
                                                    className={`kv-input ${errors.referralCode ? "is-invalid border-danger" : ""}`}
                                                    placeholder="Masukkan kode referral"
                                                    value={form.referralCode}
                                                    onChange={(event) => {
                                                      event.target.value = event.target.value.toUpperCase();
                                                      onChange(event);
                                                    }}
                                                    autoComplete="off"
                                                    autoCapitalize="characters"
                                                    spellCheck={false}
                                                    maxLength={24}
                                                  />
                                                </div>
                                                {errors.referralCode && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.referralCode}</small>}
                                              </div>
                                
                                              <label className="kv-check-row" htmlFor="agreeTerms">
                                                <input
                                                  id="agreeTerms"
                                                  type="checkbox"
                                                  checked={agreeTerms}
                                                  onChange={(event) => {
                                                    setAgreeTerms(event.target.checked);
                                                    if (event.target.checked && errors.agreeTerms) {
                                                      setErrors((prev) => ({
                                                        ...prev,
                                                        agreeTerms: ""
                                                      }));
                                                    }
                                                  }}
                                                />
                                                <span>
                                                  {copy.register_agree} <Link href="/terms" scroll={false} prefetch={false}>Terms</Link>,{" "}
                                                  <Link href="/privacy" scroll={false} prefetch={false}>Privacy</Link>, dan <Link href="/disclaimer" scroll={false} prefetch={false}>Disclaimer</Link>.
                                                </span>
                                              </label>
                                              {errors.agreeTerms && <small className="text-danger d-block mb-2"><i className="bi bi-exclamation-circle me-1" />{errors.agreeTerms}</small>}
                                
                                              <button
                                                type="submit"
                                                className="kv-btn kv-btn-primary kv-btn-full"
                                                disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting}
                                              >
                                                {submitting ? copy.register_submitting : copy.register_submit}
                                              </button>
                                            </form>
                              ) : (
                                
                                              <form onSubmit={onWhatsAppRegisterSubmit} noValidate>
                                                <div className="kv-row-2">
                                                  <div className="kv-form-group">
                                                    <label className="kv-label" htmlFor="name">
                                                      Nama
                                                    </label>
                                                    <div className="kv-input-group">
                                                      <span className="kv-input-group-icon">
                                                        <i className="bi bi-person-fill" />
                                                      </span>
                                                      <input
                                                        id="name"
                                                        name="name"
                                                        type="text"
                                                        className={`kv-input ${errors.name ? "is-invalid border-danger" : ""}`}
                                                        placeholder="Masukkan nama Anda"
                                                        value={form.name}
                                                        onChange={onChange}
                                                        autoComplete="name"
                                                        maxLength={100}
                                                        required
                                                      />
                                                    </div>
                                                    {errors.name && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.name}</small>}
                                                  </div>
                                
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
                                                        className={`kv-input ${errors.whatsapp ? "is-invalid border-danger" : ""}`}
                                                        placeholder="Contoh: 08123456789"
                                                        value={form.whatsapp}
                                                        onChange={onChange}
                                                        autoComplete="tel"
                                                        maxLength={15}
                                                        required
                                                      />
                                                    </div>
                                                    {errors.whatsapp && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.whatsapp}</small>}
                                                  </div>
                                                </div>
                                
                                                <div className="kv-row-2">
                                                  <div className="kv-form-group">
                                                    <label className="kv-label" htmlFor="password">
                                                      Password
                                                    </label>
                                                    <div className="kv-input-group">
                                                      <span className="kv-input-group-icon">
                                                        <i className="bi bi-lock-fill" />
                                                      </span>
                                                      <input
                                                        id="password"
                                                        name="password"
                                                        type={showPassword ? "text" : "password"}
                                                        className={`kv-input ${errors.password ? "is-invalid border-danger" : ""}`}
                                                        placeholder="Minimal 8 karakter"
                                                        value={form.password}
                                                        onChange={onChange}
                                                        autoComplete="new-password"
                                                        maxLength={72}
                                                        required
                                                      />
                                                      <button type="button" className="show-pass" onClick={() => setShowPassword((prev) => !prev)}>
                                                        <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} />
                                                      </button>
                                                    </div>
                                                    {errors.password && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.password}</small>}
                                                  </div>
                                
                                                  <div className="kv-form-group">
                                                    <label className="kv-label" htmlFor="confirmPassword">
                                                      Konfirmasi Password
                                                    </label>
                                                    <div className="kv-input-group">
                                                      <span className="kv-input-group-icon">
                                                        <i className="bi bi-shield-lock-fill" />
                                                      </span>
                                                      <input
                                                        id="confirmPassword"
                                                        type={showConfirmPassword ? "text" : "password"}
                                                        className={`kv-input ${errors.confirmPassword ? "is-invalid border-danger" : ""}`}
                                                        placeholder="Ulangi password"
                                                        value={confirmPassword}
                                                        onChange={(event) => {
                                                          setConfirmPassword(event.target.value);
                                                          if (errors.confirmPassword) {
                                                            setErrors((prev) => ({ ...prev, confirmPassword: "" }));
                                                          }
                                                        }}
                                                        autoComplete="new-password"
                                                        maxLength={72}
                                                        required
                                                      />
                                                      <button
                                                        type="button"
                                                        className="show-pass"
                                                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                                                      >
                                                        <i className={`bi ${showConfirmPassword ? "bi-eye-slash" : "bi-eye"}`} />
                                                      </button>
                                                    </div>
                                                    {errors.confirmPassword && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.confirmPassword}</small>}
                                                  </div>
                                                </div>
                                
                                                <div className="kv-form-group">
                                                  <label className="kv-label" htmlFor="referralCode">
                                                    Kode Referral <span className="text-muted fw-normal">(opsional)</span>
                                                  </label>
                                                  <div className="kv-input-group">
                                                    <span className="kv-input-group-icon">
                                                      <i className="bi bi-gift-fill" />
                                                    </span>
                                                    <input
                                                      id="referralCode"
                                                      name="referralCode"
                                                      type="text"
                                                      className={`kv-input ${errors.referralCode ? "is-invalid border-danger" : ""}`}
                                                      placeholder="Masukkan kode referral"
                                                      value={form.referralCode}
                                                      onChange={(event) => {
                                                        event.target.value = event.target.value.toUpperCase();
                                                        onChange(event);
                                                      }}
                                                      autoComplete="off"
                                                      autoCapitalize="characters"
                                                      spellCheck={false}
                                                      maxLength={24}
                                                    />
                                                  </div>
                                                  {errors.referralCode && <small className="text-danger d-block mt-1"><i className="bi bi-exclamation-circle me-1" />{errors.referralCode}</small>}
                                                </div>
                                
                                                <label className="kv-check-row" htmlFor="agreeTerms">
                                                  <input
                                                    id="agreeTerms"
                                                    type="checkbox"
                                                    checked={agreeTerms}
                                                    onChange={(event) => {
                                                      setAgreeTerms(event.target.checked);
                                                      if (event.target.checked && errors.agreeTerms) {
                                                        setErrors((prev) => ({ ...prev, agreeTerms: "" }));
                                                      }
                                                    }}
                                                  />
                                                  <span>
                                                    Saya menyetujui Terms, Privacy, dan Disclaimer.
                                                  </span>
                                                </label>
                                                {errors.agreeTerms && <small className="text-danger d-block mb-2"><i className="bi bi-exclamation-circle me-1" />{errors.agreeTerms}</small>}
                                
                                                <button
                                                  type="submit"
                                                  className="kv-btn kv-btn-primary kv-btn-full"
                                                  disabled={submitting}
                                                >
                                                  {submitting ? "Mendaftar..." : "Daftar dengan WhatsApp"}
                                                </button>
                                              </form>
                                          
                              )}
                          
                
                            <div className="kv-auth-divider">
                              <span>{copy.register_or}</span>
                            </div>

                            {registerMethod === "credentials" && (
                              <button
                                type="button"
                                className="kv-btn kv-btn-full mb-2 d-flex align-items-center justify-content-center gap-2"
                                style={{ backgroundColor: "#25d366", color: "white", border: "none" }}
                                disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting}
                                onClick={() => setRegisterMethod("whatsapp")}
                              >
                                <i className="bi bi-whatsapp" />
                                Daftar dengan WhatsApp OTP
                              </button>
                            )}
                
                            <button
                              type="button"
                              className="kv-btn kv-btn-google kv-btn-full mb-2"
                              disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting}
                              onClick={onGoogleRegister}
                            >
                              <i className="bi bi-google" />
                              {googleSubmitting ? copy.register_google_loading : copy.register_google}
                            </button>
                
                            <button
                              type="button"
                              className="kv-btn kv-btn-github kv-btn-full mb-2"
                              disabled={submitting || googleSubmitting || githubSubmitting || telegramSubmitting}
                              onClick={onGithubRegister}
                            >
                              <i className="bi bi-github" />
                              {githubSubmitting ? copy.register_github_loading : copy.register_github}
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
                              {copy.register_haveAccount} <Link href="/login" scroll={false} prefetch={false}>{copy.register_loginHere}</Link>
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
