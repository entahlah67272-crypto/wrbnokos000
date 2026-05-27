"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { startRegistration } from "@simplewebauthn/browser";
import AppBottomNav from "@/components/AppBottomNav";
import StatusPage from "@/components/StatusPage";
import TelegramLoginButton from "@/components/TelegramLoginButton";
import { SkeletonLoader, CardSkeleton, TableSkeleton } from "@/components/SkeletonLoader";
import { SecurityTips } from "@/components/SecurityTips";
import useSiteSettings from "@/hooks/useSiteSettings";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { useLanguageNotification } from "@/hooks/useLanguageNotification";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { getTutorialContent } from "@/lib/tutorials";
import { getLocale, getUiCopy } from "@/lib/ui-copy";
import { broadcastUiLanguageChange } from "@/lib/ui-language";
import {
  closeAlert,
  showConfirmAlert,
  showErrorAlert,
  showSuccessAlert,
  showUploadProgressAlert,
  updateUploadProgressAlert
} from "@/lib/sweetalert";

function formatCurrency(value, locale = "id-ID") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function formatDate(value, locale = "id-ID") {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    return "-";
  }

  const isIndonesian = String(locale || "id-ID").toLowerCase().startsWith("id");

  return date.toLocaleString(locale, {
    dateStyle: isIndonesian ? "long" : "medium",
    timeStyle: "short"
  });
}

function getInitials(name) {
  return String(name || "AR")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

function formatRole(value, copy) {
  const normalized = String(value || "").toLowerCase();
  if (normalized === "admin") {
    return copy.profile_roleAdmin || "Admin";
  }

  if (normalized === "reseller") {
    return "Reseller";
  }

  return copy.profile_roleUser || "User";
}

function formatStatus(value, copy) {
  return String(value || "").toLowerCase() === "suspended"
    ? copy.profile_statusSuspended || "Suspended"
    : copy.profile_statusActive || "Active";
}

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function normalizeTelegramBotUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@+/, "");
}

function getLoginProviderLabel(provider) {
  const normalized = normalizeText(provider);

  if (normalized === "credentials") {
    return "Password";
  }

  if (normalized === "google") {
    return "Google";
  }

  if (normalized === "telegram") {
    return "Telegram";
  }

  if (normalized === "github") {
    return "GitHub";
  }

  if (!normalized) {
    return "Login";
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function getBrowserLabel(userAgent) {
  const normalized = normalizeText(userAgent);

  if (!normalized || normalized === "unknown") {
    return "Browser tidak diketahui";
  }

  if (normalized.includes("telegram")) {
    return "Telegram Browser";
  }

  if (normalized.includes("edg/")) {
    return "Microsoft Edge";
  }

  if (normalized.includes("firefox/")) {
    return "Mozilla Firefox";
  }

  if (normalized.includes("opr/") || normalized.includes("opera")) {
    return "Opera";
  }

  if ((normalized.includes("safari") || normalized.includes("applewebkit")) && !normalized.includes("chrome")) {
    return "Safari";
  }

  if (normalized.includes("chrome") || normalized.includes("crios")) {
    return "Google Chrome";
  }

  return userAgent;
}

function getLoginHistoryIcon(log) {
  const provider = normalizeText(log?.provider);
  const userAgent = normalizeText(log?.userAgent);

  if (provider === "telegram" || userAgent.includes("telegram")) {
    return {
      src: "/login-history/telegram.webp",
      alt: "Telegram"
    };
  }

  if (provider === "google") {
    return {
      src: "/login-history/google.webp",
      alt: "Google"
    };
  }

  if (provider === "fingerprint") {
    return {
      src: "/login-history/fingerprint.webp",
      alt: "Fingerprint"
    };
  }

  if (provider === "github") {
    return {
      src: "/login-history/github.png",
      alt: "GitHub"
    };
  }

  if ((userAgent.includes("safari") || userAgent.includes("applewebkit")) && !userAgent.includes("chrome")) {
    return {
      src: "/login-history/safari.jpg",
      alt: "Safari"
    };
  }

  if (
    userAgent.includes("chrome") ||
    userAgent.includes("crios") ||
    userAgent.includes("edg/") ||
    userAgent.includes("opr/") ||
    userAgent.includes("opera")
  ) {
    return {
      src: "/login-history/chrome.png",
      alt: "Chrome"
    };
  }

  if (provider === "credentials") {
    return {
      src: "/login-history/credentials.png",
      alt: "Password"
    };
  }

  return {
    src: "/login-history/credentials.png",
    alt: "Login"
  };
}

function getLoginHistorySummary(log) {
  const ip = String(log?.ip || "").trim() || "IP tidak tersedia";
  const browser = getBrowserLabel(log?.userAgent);
  return `${ip} - ${browser}`;
}

function getConnectedAccountIconClass(provider) {
  const normalized = normalizeText(provider);

  if (normalized === "google") {
    return "bi-google";
  }

  if (normalized === "telegram") {
    return "bi-telegram";
  }

  if (normalized === "github") {
    return "bi-github";
  }

  if (normalized === "fingerprint") {
    return "bi-fingerprint";
  }

  return "bi-shield-lock";
}

function getConnectedAccountTheme(provider) {
  const normalized = normalizeText(provider);

  if (normalized === "google") {
    return {
      softClass: "bg-danger bg-opacity-10 text-danger border border-danger border-opacity-10",
      buttonClass: "btn btn-outline-danger rounded-3"
    };
  }

  if (normalized === "telegram") {
    return {
      softClass: "bg-primary bg-opacity-10 text-primary border border-primary border-opacity-10",
      buttonClass: "btn btn-outline-primary rounded-3"
    };
  }

  if (normalized === "github") {
    return {
      softClass: "bg-dark bg-opacity-10 text-dark border border-dark border-opacity-10",
      buttonClass: "btn btn-outline-dark rounded-3"
    };
  }

  if (normalized === "fingerprint") {
    return {
      softClass: "bg-info bg-opacity-10 text-info border border-info border-opacity-10",
      buttonClass: "btn btn-outline-info rounded-3"
    };
  }

  return {
    softClass: "bg-success bg-opacity-10 text-success border border-success border-opacity-10",
    buttonClass: "btn btn-outline-success rounded-3"
  };
}

async function copyTextToClipboard(value) {
  const text = String(value || "").trim();
  if (!text || typeof document === "undefined") {
    return false;
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }

  return copied;
}

function getConnectedAccountsList(connectedAccounts) {
  const source = connectedAccounts && typeof connectedAccounts === "object" ? connectedAccounts : {};
  return ["credentials", "google", "telegram", "github", "fingerprint"].map((provider) => ({
    provider,
    label: source?.[provider]?.label || getLoginProviderLabel(provider),
    connected: Boolean(source?.[provider]?.connected),
    identifier: String(source?.[provider]?.identifier || "").trim(),
    disconnectable: Boolean(source?.[provider]?.disconnectable)
  }));
}

function getConnectedProvidersSummary(connectedAccounts) {
  const connectedLabels = getConnectedAccountsList(connectedAccounts)
    .filter((item) => item.connected)
    .map((item) => item.label);

  if (connectedLabels.length === 0) {
    return "Belum ada akun platform lain yang terhubung.";
  }

  return `Terhubung sekarang: ${connectedLabels.join(", ")}.`;
}

function getOauthErrorMessage(errorCode) {
  const normalized = normalizeText(errorCode);

  if (normalized === "telegram_conflict") {
    return "Akun Telegram ini sudah terhubung ke user lain.";
  }

  if (normalized === "google_email_conflict") {
    return "Email Google tersebut sudah dipakai oleh akun lain.";
  }

  if (normalized === "google_conflict") {
    return "Akun Google ini sudah dipakai oleh akun lain.";
  }

  if (normalized === "google_link_session") {
    return "Session untuk menghubungkan Google sudah habis. Coba lagi dari halaman profil.";
  }

  if (normalized === "google_suspended") {
    return "Akun kamu sedang disuspend, jadi Google belum bisa dihubungkan.";
  }

  if (normalized === "github_conflict") {
    return "Akun GitHub ini sudah terhubung ke user lain.";
  }

  if (normalized === "github_email_conflict") {
    return "Email GitHub tersebut sudah dipakai oleh akun lain.";
  }

  if (normalized === "github_link_session") {
    return "Session untuk menghubungkan GitHub sudah habis. Coba lagi dari halaman profil.";
  }

  if (normalized === "github_suspended") {
    return "Akun kamu sedang disuspend, jadi GitHub belum bisa dihubungkan.";
  }

  if (normalized === "google_denied" || normalized === "github_denied") {
    return "Izin akses dibatalkan dari platform tujuan.";
  }

  if (
    normalized === "google_state" ||
    normalized === "google_token" ||
    normalized === "google_userinfo" ||
    normalized === "github_state" ||
    normalized === "github_token" ||
    normalized === "github_userinfo"
  ) {
    return "Verifikasi akun gagal diproses. Silakan coba lagi.";
  }

  if (normalized === "google_config" || normalized === "github_config") {
    return "Konfigurasi OAuth belum lengkap di server.";
  }

  return "Gagal menghubungkan akun platform. Silakan coba lagi.";
}

const AVATAR_OUTPUT_SIZE = 512;
const AVATAR_MIN_ZOOM = 1;
const AVATAR_MAX_ZOOM = 3;

function createInitialAvatarCrop() {
  return {
    zoom: 1,
    rotation: 0,
    offsetX: 0,
    offsetY: 0
  };
}

function clampNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return min;
  }

  return Math.min(max, Math.max(min, number));
}

function normalizeRotation(value) {
  const rotation = Number(value) || 0;
  return ((rotation % 360) + 360) % 360;
}

function getAvatarScaleInfo(image, crop, size = AVATAR_OUTPUT_SIZE) {
  const rotation = (normalizeRotation(crop.rotation) * Math.PI) / 180;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const rotatedWidth = Math.abs(image.width * cos) + Math.abs(image.height * sin);
  const rotatedHeight = Math.abs(image.width * sin) + Math.abs(image.height * cos);
  const baseScale = Math.max(size / rotatedWidth, size / rotatedHeight);
  const zoom = clampNumber(crop.zoom, AVATAR_MIN_ZOOM, AVATAR_MAX_ZOOM);

  return {
    baseScale,
    zoom,
    scaledWidth: rotatedWidth * baseScale * zoom,
    scaledHeight: rotatedHeight * baseScale * zoom
  };
}

function clampAvatarCrop(crop, image, size = AVATAR_OUTPUT_SIZE) {
  const nextCrop = {
    zoom: clampNumber(crop?.zoom, AVATAR_MIN_ZOOM, AVATAR_MAX_ZOOM),
    rotation: normalizeRotation(crop?.rotation),
    offsetX: Number(crop?.offsetX) || 0,
    offsetY: Number(crop?.offsetY) || 0
  };

  if (!image?.width || !image?.height) {
    return nextCrop;
  }

  const scaleInfo = getAvatarScaleInfo(image, nextCrop, size);
  const maxOffsetX = Math.max(0, (scaleInfo.scaledWidth - size) / 2);
  const maxOffsetY = Math.max(0, (scaleInfo.scaledHeight - size) / 2);

  return {
    ...nextCrop,
    offsetX: clampNumber(nextCrop.offsetX, -maxOffsetX, maxOffsetX),
    offsetY: clampNumber(nextCrop.offsetY, -maxOffsetY, maxOffsetY)
  };
}

function drawAvatarCanvas(canvas, image, crop, size = AVATAR_OUTPUT_SIZE) {
  if (!canvas || !image?.width || !image?.height) {
    return;
  }

  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }

  const safeCrop = clampAvatarCrop(crop, image, size);
  const rotation = (safeCrop.rotation * Math.PI) / 180;
  const scaleInfo = getAvatarScaleInfo(image, safeCrop, size);
  const drawWidth = image.width * scaleInfo.baseScale * scaleInfo.zoom;
  const drawHeight = image.height * scaleInfo.baseScale * scaleInfo.zoom;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2 + safeCrop.offsetX, size / 2 + safeCrop.offsetY);
  ctx.rotate(rotation);
  ctx.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();
}

function createAvatarBlob(image, crop, size = AVATAR_OUTPUT_SIZE) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    drawAvatarCanvas(canvas, image, crop, size);
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Gagal memproses gambar."));
      }
    }, "image/jpeg", 0.9);
  });
}

function formatFileSize(value) {
  const size = Number(value) || 0;
  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

export default function ProfilePage() {
  const router = useRouter();
  const siteSettings = useSiteSettings();
  const maintenanceStatus = useMaintenanceStatus();
  
  // Initialize language notification hook
  useLanguageNotification();
  
  const copy = getUiCopy(siteSettings.language);
  const locale = getLocale(siteSettings.language);
  const tutorials = getTutorialContent(siteSettings.language);
  const [loading, setLoading] = useState(true);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [savingLanguage, setSavingLanguage] = useState(false);
  const [user, setUser] = useState(null);
  const [whatsappInput, setWhatsappInput] = useState("");
  const [linkingWhatsApp, setLinkingWhatsApp] = useState(false);
  const [loginHistory, setLoginHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState(siteSettings.language || "id");
  const [busyAccountProvider, setBusyAccountProvider] = useState("");
  const [showTelegramLinkWidget, setShowTelegramLinkWidget] = useState(false);
  const [copiedText, setCopiedText] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [changingEmail, setChangingEmail] = useState(false);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [avatarEditor, setAvatarEditor] = useState(null);
  const [avatarCrop, setAvatarCrop] = useState(createInitialAvatarCrop);
  const [avatarEditorReady, setAvatarEditorReady] = useState(false);
  const [avatarDrag, setAvatarDrag] = useState(null);
  const avatarInputRef = useRef(null);
  const avatarCropCanvasRef = useRef(null);
  const avatarPreviewCanvasRef = useRef(null);
  const avatarSourceImageRef = useRef(null);
  const normalizedRole = String(user?.role || "").toLowerCase();

  const handleCopyToClipboard = useCallback(async (text, key) => {
    const success = await copyTextToClipboard(text);
    if (success) {
      setCopiedText(key);
      setTimeout(() => setCopiedText(""), 2000);
    }
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);

    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const data = (await parseJsonResponse(response)) || {};

      if (response.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      if (response.status === 403) {
        router.replace("/403", { scroll: false });
        return;
      }

      if (!response.ok) {
        await showErrorAlert("Gagal memuat profil", data.message || "Data profil tidak bisa dimuat.");
        return;
      }

      setUser(data.user || null);
      setWhatsappInput(data.user?.whatsapp || "");
      setSelectedLanguage(data.user?.language || siteSettings.language || "id");
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat memuat profil.");
    } finally {
      setLoading(false);
    }
  }, [router, siteSettings.language]);

  const loadLoginHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const response = await fetch("/api/profile/login-history", { cache: "no-store" });
      const data = await response.json();
      if (response.ok) {
        setLoginHistory(data.history || []);
      }
    } catch {
      // Sliently fail history load
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
    loadLoginHistory();
  }, [loadProfile, loadLoginHistory]);

  useEffect(() => {
    if (!user?.language) {
      setSelectedLanguage(siteSettings.language || "id");
    }
  }, [siteSettings.language, user?.language]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const linkedProvider = params.get("account_linked");
    const oauthError = params.get("oauth_error");

    if (!linkedProvider && !oauthError) {
      return;
    }

    const clearQuery = () => {
      router.replace("/profile", { scroll: false });
    };

    if (linkedProvider) {
      showSuccessAlert("Akun berhasil dihubungkan", `${getLoginProviderLabel(linkedProvider)} sekarang sudah terhubung ke akun kamu.`).finally(() => {
        clearQuery();
      });
      return;
    }

    showErrorAlert("Gagal menghubungkan akun", getOauthErrorMessage(oauthError)).finally(() => {
      clearQuery();
    });
  }, [router]);

  useEffect(() => {
    return () => {
      if (avatarEditor?.previewUrl) {
        URL.revokeObjectURL(avatarEditor.previewUrl);
      }
    };
  }, [avatarEditor?.previewUrl]);

  useEffect(() => {
    if (!avatarEditor) {
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [avatarEditor]);

  useEffect(() => {
    if (!avatarEditor?.previewUrl) {
      avatarSourceImageRef.current = null;
      return;
    }

    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) {
        return;
      }

      avatarSourceImageRef.current = image;
      setAvatarCrop(clampAvatarCrop(createInitialAvatarCrop(), image));
      setAvatarEditorReady(true);
    };
    image.onerror = () => {
      if (cancelled) {
        return;
      }

      avatarSourceImageRef.current = null;
      setAvatarEditorReady(false);
      showErrorAlert("Gambar tidak bisa dibuka", "Pilih file gambar lain yang masih valid.").finally(() => {
        setAvatarEditor(null);
        setAvatarCrop(createInitialAvatarCrop());
        setAvatarDrag(null);
        if (avatarInputRef.current) {
          avatarInputRef.current.value = "";
        }
      });
    };
    image.src = avatarEditor.previewUrl;

    return () => {
      cancelled = true;
      if (avatarSourceImageRef.current === image) {
        avatarSourceImageRef.current = null;
      }
    };
  }, [avatarEditor?.previewUrl]);

  useEffect(() => {
    if (!avatarEditorReady) {
      return;
    }

    const image = avatarSourceImageRef.current;
    if (!image) {
      return;
    }

    drawAvatarCanvas(avatarCropCanvasRef.current, image, avatarCrop);
    drawAvatarCanvas(avatarPreviewCanvasRef.current, image, avatarCrop);
  }, [avatarCrop, avatarEditorReady]);

  function resetAvatarInput() {
    if (avatarInputRef.current) {
      avatarInputRef.current.value = "";
    }
  }

  function updateAvatarCrop(updater) {
    const image = avatarSourceImageRef.current;
    setAvatarCrop((currentCrop) => {
      const nextCrop = typeof updater === "function" ? updater(currentCrop) : updater;
      return clampAvatarCrop(nextCrop, image);
    });
  }

  function closeAvatarEditor(options = {}) {
    if (uploadingAvatar && !options.force) {
      return;
    }

    setAvatarEditor(null);
    setAvatarCrop(createInitialAvatarCrop());
    setAvatarEditorReady(false);
    setAvatarDrag(null);
    avatarSourceImageRef.current = null;
    resetAvatarInput();
  }

  function openAvatarPicker() {
    if (uploadingAvatar) {
      return;
    }
    avatarInputRef.current?.click();
  }

  function resetAvatarCrop() {
    updateAvatarCrop(createInitialAvatarCrop());
  }

  function rotateAvatarCrop(amount) {
    updateAvatarCrop((currentCrop) => ({
      ...currentCrop,
      rotation: normalizeRotation(currentCrop.rotation + amount),
      offsetX: 0,
      offsetY: 0
    }));
  }

  function zoomAvatarCrop(amount) {
    updateAvatarCrop((currentCrop) => ({
      ...currentCrop,
      zoom: currentCrop.zoom + amount
    }));
  }

  function handleAvatarPointerDown(event) {
    if (!avatarEditorReady || uploadingAvatar) {
      return;
    }

    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setAvatarDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: avatarCrop.offsetX,
      originY: avatarCrop.offsetY,
      scale: AVATAR_OUTPUT_SIZE / Math.max(1, rect.width)
    });
  }

  function handleAvatarPointerMove(event) {
    if (!avatarDrag || avatarDrag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    updateAvatarCrop((currentCrop) => ({
      ...currentCrop,
      offsetX: avatarDrag.originX + (event.clientX - avatarDrag.startX) * avatarDrag.scale,
      offsetY: avatarDrag.originY + (event.clientY - avatarDrag.startY) * avatarDrag.scale
    }));
  }

  function handleAvatarPointerUp(event) {
    if (avatarDrag?.pointerId === event.pointerId) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      setAvatarDrag(null);
    }
  }

  function handleAvatarWheel(event) {
    if (!avatarEditorReady || uploadingAvatar) {
      return;
    }

    event.preventDefault();
    zoomAvatarCrop(event.deltaY > 0 ? -0.06 : 0.06);
  }

  async function uploadProfileAvatar(file) {
    return new Promise((resolve) => {
      setUploadingAvatar(true);
      showUploadProgressAlert(copy.upload_photo || "Upload Foto Profil", copy.upload_uploading || "Sedang mengunggah foto profil...");
      updateUploadProgressAlert(0);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/profile/avatar");
      xhr.responseType = "json";

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) {
          return;
        }

        const percent = Math.floor((event.loaded / event.total) * 100);
        updateUploadProgressAlert(percent);
      };

      xhr.onload = async () => {
        updateUploadProgressAlert(100);
        const data = xhr.response && typeof xhr.response === "object" ? xhr.response : null;
        closeAlert();

        if (xhr.status === 401) {
          router.replace("/401", { scroll: false });
          setUploadingAvatar(false);
          resolve();
          return;
        }

        if (xhr.status === 403) {
          router.replace("/403", { scroll: false });
          setUploadingAvatar(false);
          resolve();
          return;
        }

        if (xhr.status < 200 || xhr.status >= 300) {
          await showErrorAlert(copy.upload_error || "Upload gagal", formatApiErrorMessage(data, copy.upload_error || "Gagal upload foto profil."));
          setUploadingAvatar(false);
          resolve();
          return;
        }

        setUser((prev) => (prev ? { ...prev, ...data?.user } : prev));
        window.dispatchEvent(new Event("auth-changed"));
        await showSuccessAlert(copy.upload_success || "Foto profil diperbarui", data?.message || copy.upload_success || "Foto profil berhasil diperbarui.");
        setUploadingAvatar(false);
        resolve();
      };

      xhr.onerror = async () => {
        closeAlert();
        await showErrorAlert(copy.upload_error || "Upload gagal", "Terjadi kesalahan saat upload foto profil.");
        setUploadingAvatar(false);
        resolve();
      };

      const formData = new FormData();
      // Ensure the second parameter is treated as a file with a name
      if (file instanceof Blob && !(file instanceof File)) {
          formData.append("avatar", file, "avatar.jpg");
      } else {
          formData.append("avatar", file);
      }
      xhr.send(formData);
    });
  }

  async function onAvatarChange(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const maxSize = 2 * 1024 * 1024;
    const allowedTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];

    if (file.size > maxSize) {
      await showErrorAlert("File Terlalu Besar", "Ukuran foto maksimal adalah 2MB.");
      resetAvatarInput();
      return;
    }

    const fileName = String(file.name || "").toLowerCase();
    const isImageExtension = fileName.endsWith(".png") || fileName.endsWith(".jpg") || fileName.endsWith(".jpeg") || fileName.endsWith(".webp") || fileName.endsWith(".gif");
    const isImageMime = allowedTypes.includes(file.type);

    if (!isImageMime && !isImageExtension) {
      await showErrorAlert("Format Tidak Didukung", "Hanya diperbolehkan format PNG, JPG, WebP, atau GIF.");
      resetAvatarInput();
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setAvatarEditor({
      file,
      previewUrl,
      fileName: file.name || "avatar",
      fileSize: file.size
    });
    setAvatarCrop(createInitialAvatarCrop());
    setAvatarEditorReady(false);
    resetAvatarInput();
  }

  async function handleAvatarEditorUpload() {
    const image = avatarSourceImageRef.current;
    if (!avatarEditor || !image) {
      await showErrorAlert("Gambar belum siap", "Tunggu preview foto selesai dimuat.");
      return;
    }

    try {
      setUploadingAvatar(true);
      const processedBlob = await createAvatarBlob(image, avatarCrop);
      const processedFile = new File([processedBlob], "avatar.jpg", { type: "image/jpeg" });
      await uploadProfileAvatar(processedFile);
      closeAvatarEditor({ force: true });
    } catch (error) {
      await showErrorAlert("Gagal", error.message || "Gagal memproses foto.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleChangeEmail(e) {
    e.preventDefault();
    if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      await showErrorAlert("Format Email", "Silakan masukkan format email yang valid.");
      return;
    }

    if (newEmail.toLowerCase().trim() === user?.email?.toLowerCase()) {
      await showErrorAlert("Email Sama", "Email baru tidak boleh sama dengan email saat ini.");
      return;
    }

    const confirm = await showConfirmAlert({
      title: copy.profile_changeEmail || "Ganti Email?",
      text: `Link verifikasi akan dikirim ke ${newEmail}. Anda harus memverifikasi email baru ini sebelum perubahan diterapkan.`,
      confirmButtonText: copy.profile_sendVerification || "Kirim Verifikasi",
      cancelButtonText: "Batal"
    });

    if (!confirm?.isConfirmed) {
      return;
    }

    setChangingEmail(true);
    try {
      const response = await fetch("/api/profile/change-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newEmail })
      });

      const data = await response.json();
      if (response.ok) {
        await showSuccessAlert("Permintaan Terkirim", data.message || "Link verifikasi telah dikirim.");
        setNewEmail("");
      } else {
        await showErrorAlert("Gagal", data.message || "Gagal memproses perubahan email.");
      }
    } catch (error) {
      await showErrorAlert("Terjadi Kesalahan", "Terjadi kesalahan koneksi saat memproses perubahan email.");
    } finally {
      setChangingEmail(false);
    }
  }

  async function handleLanguageSave(event) {
    event.preventDefault();

    const activeLanguage = user?.language || siteSettings.language || "id";
    if (!selectedLanguage || selectedLanguage === activeLanguage) {
      broadcastUiLanguageChange(activeLanguage);
      return;
    }

    setSavingLanguage(true);

    try {
      const response = await fetch("/api/profile/preferences", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          language: selectedLanguage
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }

        if (response.status === 403) {
          router.replace("/403", { scroll: false });
          return;
        }

        await showErrorAlert("Gagal menyimpan bahasa", data.message || "Preferensi bahasa tidak bisa disimpan.");
        return;
      }

      setUser((prev) => (prev ? { ...prev, ...data.user } : data.user));
      const nextLanguage = broadcastUiLanguageChange(data.user?.language || selectedLanguage);
      setSelectedLanguage(nextLanguage);
      window.dispatchEvent(new Event("auth-changed"));
      
      const currentPath = window.location.pathname;
      const SUPPORTED_LOCALES = new Set(["id", "en", "ar", "ru"]);
      const firstSegment = String(currentPath.split("/")[1] || "").toLowerCase();
      
      let newPath = currentPath;
      
      if (SUPPORTED_LOCALES.has(firstSegment)) {
        newPath = currentPath.slice(1 + firstSegment.length) || "/";
      }
      
      if (nextLanguage !== "id") {
        newPath = `/${nextLanguage}${newPath}`;
      }
      
      window.location.href = newPath;
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat menyimpan bahasa.");
    } finally {
      setSavingLanguage(false);
    }
  }

  async function handleConnectWhatsApp() {
    if (!whatsappInput.trim()) return;
    setLinkingWhatsApp(true);
    try {
      const response = await fetch("/api/profile/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp: whatsappInput })
      });
      const data = await response.json();
      if (response.ok) {
        setUser((prev) => (prev ? { ...prev, ...data.user } : data.user));
        window.dispatchEvent(new Event("auth-changed"));
        await showSuccessAlert("Berhasil ditautkan", "Nomor WhatsApp Anda berhasil ditautkan!");
      } else {
        await showErrorAlert("Gagal menautkan", data.message || "Gagal menautkan nomor WhatsApp.");
      }
    } catch {
      await showErrorAlert("Gagal menautkan", "Terjadi kesalahan koneksi.");
    } finally {
      setLinkingWhatsApp(false);
    }
  }

  async function handleDisconnectWhatsApp() {
    const confirm = await showConfirmAlert({
      title: "Putuskan tautan WhatsApp?",
      text: "Anda tidak akan bisa menanyakan saldo dan pesanan lewat WhatsApp bot lagi.",
      confirmButtonText: "Ya, Putuskan",
      cancelButtonText: "Batal"
    });
    if (!confirm?.isConfirmed) return;

    setLinkingWhatsApp(true);
    try {
      const response = await fetch("/api/profile/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp: "" })
      });
      const data = await response.json();
      if (response.ok) {
        setUser((prev) => (prev ? { ...prev, ...data.user } : data.user));
        setWhatsappInput("");
        window.dispatchEvent(new Event("auth-changed"));
        await showSuccessAlert("Tautan diputuskan", "Nomor WhatsApp Anda berhasil diputuskan.");
      } else {
        await showErrorAlert("Gagal memutuskan", data.message || "Gagal memutuskan tautan.");
      }
    } catch {
      await showErrorAlert("Gagal memutuskan", "Terjadi kesalahan koneksi.");
    } finally {
      setLinkingWhatsApp(false);
    }
  }

  async function handleLogout() {
    const confirm = await showConfirmAlert({
      title: "Keluar dari akun?",
      text: "Kamu harus login lagi untuk melanjutkan.",
      confirmButtonText: "Ya, Keluar",
      cancelButtonText: "Batal"
    });
    if (!confirm?.isConfirmed) {
      return;
    }

    setLoggingOut(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const data = (await parseJsonResponse(response)) || {};

      if (!response.ok) {
        await showErrorAlert("Logout gagal", formatApiErrorMessage(data, "Tidak bisa keluar akun saat ini."));
        return;
      }

      await showSuccessAlert("Logout berhasil", data?.message || "Kamu sudah keluar dari akun.");
      window.dispatchEvent(new CustomEvent("auth-changed", { detail: { authState: "logged-out" } }));
      router.push("/login");
      router.refresh();
    } catch {
      await showErrorAlert("Logout gagal", "Terjadi kesalahan saat logout.");
    } finally {
      setLoggingOut(false);
    }
  }

  async function handleConnectProvider(provider) {
    const normalized = normalizeText(provider);

    if (normalized === "google") {
      setBusyAccountProvider("google");
      window.location.href = "/api/auth/google?intent=link";
      return;
    }

    if (normalized === "github") {
      setBusyAccountProvider("github");
      window.location.href = "/api/auth/github?intent=link";
      return;
    }

    if (normalized === "telegram") {
      const isTelegramLinked = Boolean(user?.connectedAccounts?.telegram?.connected);
      if (isTelegramLinked) {
        await showSuccessAlert("Telegram sudah tertaut", "Akun Telegram kamu sudah terhubung ke akun ini.");
        return;
      }

      if (!siteSettings.telegramUsername) {
        await showErrorAlert("Bot Telegram belum siap", "Username bot Telegram belum dikonfigurasi di server.");
        return;
      }

      setShowTelegramLinkWidget((prev) => !prev);
      return;
    }

    if (normalized === "fingerprint") {
      handleConnectFingerprint();
      return;
    }
  }

  async function handleConnectFingerprint() {
    setBusyAccountProvider("fingerprint");
    try {
      const response = await fetch("/api/auth/webauthn/register/options");
      if (!response.ok) {
        throw new Error("Gagal mengambil opsi pendaftaran.");
      }

      const options = await response.json();
      
      // Check if fingerprint is already enabled
      if (options.alreadyEnabled) {
        const proceed = await showConfirmAlert({
          title: "Fingerprint Sudah Diaktifkan",
          text: `Anda sudah memiliki ${options.credentialCount} kredensial fingerprint terdaftar. Apakah Anda ingin mendaftar kredensial tambahan?`,
          confirmButtonText: "Ya, Daftar Lagi",
          cancelButtonText: "Batal"
        });
        
        if (!proceed?.isConfirmed) {
          setBusyAccountProvider("");
          return;
        }
      }

      const regResponse = await startRegistration({ optionsJSON: options });

      const verifyResponse = await fetch("/api/auth/webauthn/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(regResponse),
      });

      if (!verifyResponse.ok) {
        const data = await verifyResponse.json();
        throw new Error(data.message || "Gagal memverifikasi fingerprint.");
      }

      const resultMessage = options.alreadyEnabled 
        ? "Kredensial Fingerprint Tambahan Berhasil Tervalidasi"
        : "Fingerprint Berhasil Tervalidasi";
      const resultText = options.alreadyEnabled
        ? "Kredensial fingerprint baru telah ditambahkan. Sekarang Anda bisa login menggunakan kredensial ini."
        : "Sekarang Anda bisa login menggunakan fingerprint.";
      
      await showSuccessAlert(resultMessage, resultText);
      loadProfile();
    } catch (error) {
      console.error("Fingerprint Registration Error:", error);
      // Suppress WebAuthn user cancellation and not allowed errors
      if (error.name === "AbortError" || error.name === "NotAllowedError") {
        setBusyAccountProvider("");
        return;
      }
      
      let errorMessage = error.message || "Pastikan perangkat Anda mendukung sensor sidik jari.";
      // Hide WebAuthn API errors
      if (errorMessage.includes("timed out or was not allowed")) {
        errorMessage = "Pastikan perangkat Anda mendukung sensor sidik jari.";
      }
      await showErrorAlert("Gagal Tautkan Fingerprint", errorMessage);
    } finally {
      setBusyAccountProvider("");
    }
  }


  async function handleTelegramLinkAuth(telegramUser) {
    console.log("[ProfilePage] Telegram link auth received:", { id: telegramUser?.id, username: telegramUser?.username, hash: !!telegramUser?.hash });
    setBusyAccountProvider("telegram");

    try {
      const response = await fetch("/api/auth/telegram", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ...telegramUser,
          intent: "link"
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      console.log("[ProfilePage] Telegram link response:", { status: response.status, hasUser: !!data.user, message: data.message });
      
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }

        if (response.status === 403) {
          router.replace("/403", { scroll: false });
          return;
        }

        await showErrorAlert("Gagal menghubungkan Telegram", data.message || "Akun Telegram belum bisa dihubungkan.");
        return;
      }

      setUser((prev) => (prev ? { ...prev, ...data.user } : data.user));
      setShowTelegramLinkWidget(false);
      window.dispatchEvent(new Event("auth-changed"));
      await showSuccessAlert("Telegram terhubung", data.message || "Akun Telegram berhasil dihubungkan.");
    } catch (error) {
      console.error("[ProfilePage] Telegram link error:", error);
      await showErrorAlert("Terjadi kesalahan", "Koneksi ke server terputus saat menghubungkan Telegram.");
    } finally {
      setBusyAccountProvider("");
    }
  }

  async function handleDisconnectProvider(provider) {
    const providerLabel = getLoginProviderLabel(provider);
    const confirm = await showConfirmAlert({
      title: `Putuskan tautan ${providerLabel}?`,
      text: `Akun ${providerLabel} tidak akan bisa dipakai lagi untuk login sampai dihubungkan kembali.`,
      confirmButtonText: "Ya, putuskan",
      cancelButtonText: "Batal"
    });

    if (!confirm?.isConfirmed) {
      return;
    }

    setBusyAccountProvider(provider);

    try {
      const response = await fetch("/api/profile/connected-accounts", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ provider })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }

        if (response.status === 403) {
          router.replace("/403", { scroll: false });
          return;
        }

        await showErrorAlert("Gagal memutuskan tautan", data.message || "Tautan platform belum bisa dilepas.");
        return;
      }

      setUser((prev) => (prev ? { ...prev, ...data.user } : data.user));
      if (provider === "telegram") {
        setShowTelegramLinkWidget(false);
      }
      window.dispatchEvent(new Event("auth-changed"));
      await showSuccessAlert("Tautan dilepas", data.message || `Akun ${providerLabel} berhasil diputuskan.`);
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Koneksi ke server terputus saat memutuskan tautan.");
    } finally {
      setBusyAccountProvider("");
    }
  }

  const connectedAccounts = getConnectedAccountsList(user?.connectedAccounts);

  const telegramAccount = connectedAccounts.find((item) => item.provider === "telegram");
  const isTelegramLinked = Boolean(telegramAccount?.connected);
  const telegramBotUsername = normalizeTelegramBotUsername(siteSettings.telegramUsername);
  const telegramBotUrl = telegramBotUsername ? `https://t.me/${telegramBotUsername}` : "";
  const telegramIdentifier = String(telegramAccount?.identifier || "").trim();
  const referralCode = String(user?.referralCode || "").trim();
  const referralLink =
    referralCode && typeof window !== "undefined"
      ? `${window.location.origin}/register?ref=${encodeURIComponent(referralCode)}`
      : referralCode
        ? `/register?ref=${encodeURIComponent(referralCode)}`
        : "";

  if (maintenanceStatus.enabled) {
    return (
      <StatusPage
        code="503"
        title="Website Sedang Maintenance"
        description={maintenanceStatus.message}
        primaryHref="/"
        primaryLabel="Coba Lagi"
        secondaryHref="/login"
        secondaryLabel="Masuk Admin"
      />
    );
  }

  return (
    <div className="kv-user-app kv-profile-page kv-has-bottom-nav">
      <header className="kv-dep-header px-3 py-4 border-bottom mb-4 bg-white shadow-sm" style={{ backdropFilter: "blur(10px)", backgroundColor: "rgba(255, 255, 255, 0.85) !important", position: "sticky", top: 0, zIndex: 100 }}>
        <div className="row align-items-center">
          <div className="col-auto">
            <Link href="/dashboard" className="btn btn-light rounded-circle shadow-sm border-0" style={{ width: "40px", height: "40px", display: "grid", placeItems: "center" }} aria-label="Kembali ke dashboard" scroll={false}>
              <i className="bi bi-arrow-left" />
            </Link>
          </div>
          <div className="col">
            <h1 className="h5 mb-0 fw-bold" style={{ letterSpacing: "-0.01em" }}>{copy.profile_title || "Profil Akun"}</h1>
            <p className="text-muted" style={{ fontSize: "0.7rem", marginBottom: 0 }}>{copy.profile_subtitle || "Kelola data akun dan foto profil kamu."}</p>
          </div>
        </div>
      </header>

      {avatarEditor ? (
        <div className="kv-avatar-editor-backdrop" role="dialog" aria-modal="true" aria-label="Crop foto profil">
          <div className="kv-avatar-editor-modal">
            <div className="kv-avatar-editor-head">
              <div>
                <div className="kv-avatar-editor-eyebrow">Foto Profil</div>
                <h2>Crop Foto</h2>
              </div>
              <button
                type="button"
                className="kv-avatar-editor-icon-btn"
                onClick={() => closeAvatarEditor()}
                disabled={uploadingAvatar}
                title="Tutup"
                aria-label="Tutup editor foto"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <div className="kv-avatar-editor-body">
              <div className="kv-avatar-crop-panel">
                <div
                  className={`kv-avatar-crop-stage ${avatarDrag ? "is-dragging" : ""}`}
                  onPointerDown={handleAvatarPointerDown}
                  onPointerMove={handleAvatarPointerMove}
                  onPointerUp={handleAvatarPointerUp}
                  onPointerCancel={handleAvatarPointerUp}
                  onWheel={handleAvatarWheel}
                >
                  <canvas ref={avatarCropCanvasRef} aria-label="Area crop foto profil" />
                  {!avatarEditorReady ? (
                    <div className="kv-avatar-editor-loading">
                      <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
                      <span>Memuat gambar...</span>
                    </div>
                  ) : null}
                  <div className="kv-avatar-crop-ring" />
                  <div className="kv-avatar-crop-lines" />
                </div>
              </div>

              <div className="kv-avatar-editor-side">
                <div className="kv-avatar-preview-wrap">
                  <canvas ref={avatarPreviewCanvasRef} className="kv-avatar-preview-canvas" aria-label="Preview foto profil" />
                </div>
                <div className="kv-avatar-file-meta">
                  <strong>{avatarEditor.fileName}</strong>
                  <span>{formatFileSize(avatarEditor.fileSize)}</span>
                </div>

                <div className="kv-avatar-control-group">
                  <div className="kv-avatar-control-label">
                    <span>Zoom</span>
                    <strong>{Math.round(avatarCrop.zoom * 100)}%</strong>
                  </div>
                  <div className="kv-avatar-range-row">
                    <button
                      type="button"
                      className="kv-avatar-editor-icon-btn"
                      onClick={() => zoomAvatarCrop(-0.1)}
                      disabled={!avatarEditorReady || uploadingAvatar}
                      title="Zoom out"
                      aria-label="Zoom out"
                    >
                      <i className="bi bi-dash-lg" />
                    </button>
                    <input
                      type="range"
                      min={AVATAR_MIN_ZOOM}
                      max={AVATAR_MAX_ZOOM}
                      step="0.01"
                      value={avatarCrop.zoom}
                      onChange={(event) => updateAvatarCrop((currentCrop) => ({
                        ...currentCrop,
                        zoom: Number(event.target.value)
                      }))}
                      disabled={!avatarEditorReady || uploadingAvatar}
                      aria-label="Zoom foto"
                    />
                    <button
                      type="button"
                      className="kv-avatar-editor-icon-btn"
                      onClick={() => zoomAvatarCrop(0.1)}
                      disabled={!avatarEditorReady || uploadingAvatar}
                      title="Zoom in"
                      aria-label="Zoom in"
                    >
                      <i className="bi bi-plus-lg" />
                    </button>
                  </div>
                </div>

                <div className="kv-avatar-control-group">
                  <div className="kv-avatar-control-label">
                    <span>Rotasi</span>
                    <strong>{avatarCrop.rotation} deg</strong>
                  </div>
                  <div className="kv-avatar-tool-row">
                    <button
                      type="button"
                      className="btn btn-light border rounded-3"
                      onClick={() => rotateAvatarCrop(-90)}
                      disabled={!avatarEditorReady || uploadingAvatar}
                    >
                      <i className="bi bi-arrow-counterclockwise me-2" />
                      Kiri
                    </button>
                    <button
                      type="button"
                      className="btn btn-light border rounded-3"
                      onClick={() => rotateAvatarCrop(90)}
                      disabled={!avatarEditorReady || uploadingAvatar}
                    >
                      <i className="bi bi-arrow-clockwise me-2" />
                      Kanan
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary rounded-3"
                      onClick={resetAvatarCrop}
                      disabled={!avatarEditorReady || uploadingAvatar}
                    >
                      <i className="bi bi-arrow-repeat me-2" />
                      Reset
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="kv-avatar-editor-actions">
              <button
                type="button"
                className="btn btn-light border rounded-3"
                onClick={openAvatarPicker}
                disabled={uploadingAvatar}
              >
                <i className="bi bi-image me-2" />
                Ganti File
              </button>
              <div className="kv-avatar-editor-action-main">
                <button
                  type="button"
                  className="btn btn-outline-secondary rounded-3"
                  onClick={() => closeAvatarEditor()}
                  disabled={uploadingAvatar}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-success rounded-3 fw-bold"
                  onClick={handleAvatarEditorUpload}
                  disabled={!avatarEditorReady || uploadingAvatar}
                >
                  {uploadingAvatar ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true" />
                      Upload...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-check2-circle me-2" />
                      Simpan Foto
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <main>
        <div className="container px-3">
          <div className="row g-4">
            <div className="col-12">
              <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-1">
                <div className="p-3 d-flex justify-content-between align-items-center" style={{ background: "linear-gradient(135deg, rgba(var(--accent-rgb), 0.05), transparent)" }}>
                  <div>
                    <div className="text-muted small fw-bold text-uppercase mb-1" style={{ letterSpacing: "0.05em" }}>
                      <i className="bi bi-wallet2 text-success me-1" /> {copy.profile_balance || "Saldo"}
                    </div>
                    <div className="h3 mb-0 fw-bold text-dark" style={{ letterSpacing: "-0.02em" }}>{formatCurrency(user?.balance, locale)}</div>
                  </div>
                  <div className="text-end">
                    <span className="badge bg-success bg-opacity-10 text-success rounded-pill px-3 py-2 border border-success border-opacity-25 fw-bold">
                      {formatRole(user?.role, copy)}
                    </span>
                    <div className="text-muted mt-1" style={{ fontSize: "0.65rem" }}>Tipe Akun</div>
                  </div>
                </div>
              </div>
            </div>

          <div className="col-12">
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-4">
              {loading ? (
                <div className="text-center py-4">
                  <div className="mb-3">
                    <SkeletonLoader width="100px" height="100px" borderRadius="50%" style={{ margin: "0 auto 16px" }} />
                  </div>
                  <SkeletonLoader width="60%" height="24px" borderRadius="6px" style={{ margin: "0 auto 12px" }} />
                  <SkeletonLoader width="70%" height="16px" borderRadius="4px" style={{ margin: "0 auto" }} />
                </div>
              ) : (
                <div className="text-center">
                  <div className="position-relative d-inline-block mb-3">
                    <div
                      className="rounded-circle shadow-sm border overflow-hidden bg-light d-flex align-items-center justify-content-center mx-auto"
                      style={{ width: "100px", height: "100px", fontSize: "2rem", fontWeight: "bold", color: "var(--green)" }}
                    >
                      {user?.avatarUrl ? (
                         
                        <img
                          src={user.avatarUrl}
                          alt={user.name || "Avatar"}
                          className="w-100 h-100 object-fit-cover"
                          onError={(event) => {
                            event.currentTarget.onerror = null;
                            event.currentTarget.src = "/favicon.png";
                          }}
                        />
                      ) : (
                        <span>{getInitials(user?.name)}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-success position-absolute bottom-0 end-0 rounded-circle shadow p-0 d-flex align-items-center justify-content-center"
                      style={{ width: "32px", height: "32px", border: "2px solid white" }}
                      onClick={openAvatarPicker}
                      disabled={uploadingAvatar}
                    >
                      <i className={`bi ${uploadingAvatar ? "bi-arrow-repeat spin" : "bi-camera-fill"} small`} />
                    </button>
                  </div>

                  <h2 className="h5 fw-bold mb-1">{user?.name || "-"}</h2>
                  <p className="text-muted small mb-3">{user?.email || "-"}</p>
                  <div className="badge bg-light text-muted border px-3 py-2 rounded-pill font-monospace small">
                    {copy.profile_created || "Member Sejak"}: {formatDate(user?.createdAt, locale)}
                  </div>

                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="d-none"
                    onChange={onAvatarChange}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="col-12">
            <div className="d-flex align-items-center gap-2 mb-3 px-1">
              <div className="rounded-circle bg-success bg-opacity-10 d-flex align-items-center justify-content-center" style={{ width: "32px", height: "32px" }}>
                <i className="bi bi-gift-fill text-success" />
              </div>
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">
                Referral
              </span>
            </div>
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-3">
              {loading ? (
                <CardSkeleton lines={3} />
              ) : (
                <div className="d-grid gap-3">
                  <div>
                    <div className="text-muted small mb-1">Kode Referral Kamu</div>
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <span className="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25 rounded-pill px-3 py-2 font-monospace">
                        {referralCode || "-"}
                      </span>
                      {referralCode ? (
                        <button
                          type="button"
                          className={`kv-copy-btn ${copiedText === "referral-code" ? "copied" : ""}`}
                          onClick={() => handleCopyToClipboard(referralCode, "referral-code")}
                          title="Salin kode referral"
                        >
                          <i className={`bi ${copiedText === "referral-code" ? "bi-check-lg" : "bi-copy"}`} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {referralLink ? (
                    <div>
                      <div className="text-muted small mb-1">Link Referral</div>
                      <div className="d-flex align-items-center gap-2">
                        <span className="text-truncate small font-monospace text-dark">{referralLink}</span>
                        <button
                          type="button"
                          className={`kv-copy-btn flex-shrink-0 ${copiedText === "referral-link" ? "copied" : ""}`}
                          onClick={() => handleCopyToClipboard(referralLink, "referral-link")}
                          title="Salin link referral"
                        >
                          <i className={`bi ${copiedText === "referral-link" ? "bi-check-lg" : "bi-copy"}`} />
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <div className="row g-2">
                    <div className="col-6">
                      <div className="bg-light-subtle border rounded-4 p-3">
                        <div className="text-muted small">Bonus Diterima</div>
                        <div className="fw-bold text-success">{formatCurrency(user?.referralStats?.totalBonus || 0, locale)}</div>
                      </div>
                    </div>
                    <div className="col-6">
                      <div className="bg-light-subtle border rounded-4 p-3">
                        <div className="text-muted small">Top Up Referral</div>
                        <div className="fw-bold text-dark">{Number(user?.referralStats?.totalRewards || 0)}x</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="col-12">
            <div className="d-flex align-items-center gap-2 mb-3 px-1">
              <div className="rounded-circle bg-success bg-opacity-10 d-flex align-items-center justify-content-center" style={{ width: "32px", height: "32px" }}>
                <i className="bi bi-person-vcard text-success" />
              </div>
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">
                {copy.profile_dataTitle || "Data Akun"}
              </span>
            </div>
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white">
              {loading ? (
                <div className="p-3">
                  <CardSkeleton lines={8} />
                </div>
              ) : (
                <div className="list-group list-group-flush">
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-light">
                    <span className="text-muted small">{copy.profile_uid || "User ID"}</span>
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-bold text-dark font-monospace small">{user?.id || user?._id || "-"}</span>
                      {(user?.id || user?._id) && (
                        <button 
                          type="button" 
                          className={`kv-copy-btn ${copiedText === "uid" ? "copied" : ""}`}
                          style={{ width: "24px", height: "24px", fontSize: "0.75rem" }}
                          onClick={() => handleCopyToClipboard(user.id || user._id, "uid")}
                          title={copy.dashboard_copyId || "Salin ID"}
                        >
                          <i className={`bi ${copiedText === "uid" ? "bi-check-lg" : "bi-copy"}`} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-light">
                    <span className="text-muted small">{copy.profile_name || "Nama"}</span>
                    <span className="fw-bold text-dark">{user?.name || "-"}</span>
                  </div>
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-light">
                    <span className="text-muted small">{copy.profile_email || "Email"}</span>
                    <div className="d-flex align-items-center gap-2">
                       <span className="fw-bold text-dark">{user?.email || "-"}</span>
                       <button 
                         type="button" 
                         className={`kv-copy-btn ${showEmailForm ? "active" : ""}`}
                         style={{ width: "26px", height: "26px", fontSize: "0.8rem", backgroundColor: showEmailForm ? "var(--green)" : "rgba(var(--accent-rgb), 0.1)", color: showEmailForm ? "white" : "var(--green)" }}
                         onClick={() => setShowEmailForm(!showEmailForm)}
                         title={copy.profile_changeEmail || "Ganti Email"}
                       >
                         <i className={`bi ${showEmailForm ? "bi-x-lg" : "bi-pencil-fill"}`} />
                       </button>
                    </div>
                  </div>
                  {showEmailForm && (
                  <div className="list-group-item py-3 bg-light-subtle border-light transition-all animation-fade-in">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                       <span className="fw-bold text-dark small">{copy.profile_changeEmail || "Ganti Email"}</span>
                    </div>
                    <form onSubmit={handleChangeEmail} className="d-flex gap-2">
                      <input 
                        type="email" 
                        className="form-control form-control-sm border-light bg-white shadow-sm" 
                        placeholder={copy.profile_newEmailPlaceholder || "emailbaru@example.com"}
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        required
                        style={{ borderRadius: "10px", padding: "8px 12px" }}
                      />
                      <button 
                        type="submit" 
                        className="kv-btn kv-btn-primary kv-btn-sm text-nowrap" 
                        disabled={changingEmail}
                        style={{ borderRadius: "10px", padding: "0 15px", height: "38px" }}
                      >
                        {changingEmail ? (
                          <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>
                        ) : <i className="bi bi-send-fill" />}
                        {changingEmail ? "" : (copy.profile_sendVerification || "Kirim")}
                      </button>
                    </form>
                    <div className="text-muted mt-2" style={{ fontSize: "0.65rem", lineHeight: "1.4" }}>
                      {copy.profile_changeEmailSubtitle || "Tautkan alamat email baru. Verifikasi diperlukan via email baru tersebut."}
                    </div>
                  </div>
                  )}
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-light">
                    <span className="text-muted small">{copy.profile_role || "Role"}</span>
                    <span
                      className={`badge rounded-pill ${
                        normalizedRole === "admin"
                          ? "bg-danger bg-opacity-10 text-danger"
                          : normalizedRole === "reseller"
                            ? "bg-warning bg-opacity-10 text-warning"
                            : "bg-primary bg-opacity-10 text-primary"
                      }`}
                    >
                      {formatRole(user?.role, copy)}
                    </span>
                  </div>
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-light">
                    <span className="text-muted small">{copy.profile_status || "Status"}</span>
                    <span className={`badge ${user?.status === "active" ? "bg-success" : "bg-danger"} bg-opacity-10 ${user?.status === "active" ? "text-success" : "text-danger"} rounded-pill`}>
                      {formatStatus(user?.status, copy)}
                    </span>
                  </div>
                  {String(user?.status || "").toLowerCase() === "suspended" && user?.suspensionReason && (
                    <div className="list-group-item d-flex flex-column gap-2 py-3 bg-transparent border-light alert alert-danger m-0">
                      <div className="d-flex gap-2">
                        <i className="bi bi-exclamation-circle-fill text-danger" style={{ fontSize: "1.1rem" }} />
                        <span className="fw-bold small">Alasan Suspend</span>
                      </div>
                      <p className="text-dark small m-0">{user.suspensionReason}</p>
                      <p className="text-muted small m-0">
                        Jika Anda merasa ini adalah kesalahan, hubungi dukungan pelanggan kami.
                      </p>
                    </div>
                  )}
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-light">
                    <span className="text-muted small">{copy.profile_balance || "Saldo"}</span>
                    <span className="fw-bold text-success">{formatCurrency(user?.balance, locale)}</span>
                  </div>
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-light">
                    <span className="text-muted small">{copy.profile_languageTitle || "Bahasa"}</span>
                    <span className="fw-bold text-dark d-flex align-items-center gap-2">
                      {String(selectedLanguage || user?.language || "id") === "en" ? "EN" : "ID"}
                    </span>
                  </div>
                  <div className="list-group-item d-flex justify-content-between align-items-center py-3 bg-transparent border-0 mb-2">
                    <span className="text-muted small">{copy.profile_created || "Member Sejak"}</span>
                    <span className="fw-bold text-dark">{formatDate(user?.createdAt, locale)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="col-12">
            <div className="d-flex align-items-center gap-2 mb-3 px-1">
              <div className="rounded-circle bg-danger bg-opacity-10 d-flex align-items-center justify-content-center" style={{ width: "32px", height: "32px" }}>
                <i className="bi bi-exclamation-diamond text-danger" />
              </div>
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">
                Keamanan Akun
              </span>
            </div>
            {loading ? (
              <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-3">
                <CardSkeleton lines={4} />
              </div>
            ) : (
              <SecurityTips user={user} connectedAccounts={connectedAccounts} />
            )}
          </div>

          <div className="col-12" style={{marginTop: "2rem"}}>
            <div className="d-flex align-items-center gap-2 mb-3 px-1">
              <div className="rounded-circle bg-dark bg-opacity-10 d-flex align-items-center justify-content-center" style={{ width: "32px", height: "32px" }}>
                <i className="bi bi-link-45deg text-dark" />
              </div>
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">Akun Terhubung</span>
            </div>
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-3">
              <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4 px-2">
                <div>
                  <h3 className="h6 fw-bold mb-1">Keamanan Login</h3>
                  <p className="text-muted" style={{ fontSize: "0.75rem", marginBottom: 0 }}>
                    Sambungkan Google, Telegram, atau GitHub supaya akun ini bisa dipakai login dari beberapa platform.
                  </p>
                </div>
              </div>

              <div
                className={`rounded-4 p-3 mb-4 border ${
                  isTelegramLinked
                    ? "bg-success bg-opacity-10 border-success border-opacity-25"
                    : "bg-warning bg-opacity-10 border-warning border-opacity-25"
                }`}
              >
                <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
                  <div>
                    <div className="fw-bold text-dark mb-1">
                      <i className={`bi ${isTelegramLinked ? "bi-check-circle-fill text-success" : "bi-exclamation-triangle-fill text-warning"} me-2`} />
                      {isTelegramLinked ? "Telegram sudah tertaut" : "Telegram belum tertaut"}
                    </div>
                    <div className="text-muted small">
                      {isTelegramLinked
                        ? `Akun ini sudah terhubung ${telegramIdentifier ? `sebagai ${telegramIdentifier}` : "ke Telegram"} dan siap menerima notifikasi otomatis.`
                        : "Tautkan Telegram supaya notifikasi OTP, deposit, dan menu bot bisa dipakai langsung dari Telegram."}
                    </div>
                  </div>
                  <span
                    className={`badge rounded-pill ${
                      isTelegramLinked
                        ? "bg-success text-white"
                        : "bg-warning text-dark"
                    }`}
                  >
                    {isTelegramLinked ? "Tertaut" : "Belum Tertaut"}
                  </span>
                </div>

                <div className="d-flex gap-2 flex-wrap mt-3">
                  {!isTelegramLinked ? (
                    <button
                      type="button"
                      className="btn btn-warning rounded-3"
                      disabled={!siteSettings.telegramUsername || busyAccountProvider === "telegram"}
                      onClick={() => handleConnectProvider("telegram")}
                    >
                      {busyAccountProvider === "telegram" ? "Memproses..." : "Tautkan Telegram"}
                    </button>
                  ) : null}

                  {telegramBotUrl ? (
                    <a
                      href={telegramBotUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={`btn ${isTelegramLinked ? "btn-success" : "btn-outline-dark"} rounded-3`}
                    >
                      {isTelegramLinked ? "Buka Bot Telegram" : "Chat Bot Telegram"}
                    </a>
                  ) : null}
                </div>

                {!isTelegramLinked && showTelegramLinkWidget ? (
                  <div className="mt-3 border-top pt-3 text-center transition-all animation-fade-in">
                    <div className="small text-muted mb-3 d-flex align-items-center justify-content-center gap-2">
                       <i className="bi bi-info-circle" />
                       Login ke Telegram untuk menghubungkan akun ini
                    </div>
                    <TelegramLoginButton
                      botUsername={siteSettings.telegramUsername}
                      onAuth={handleTelegramLinkAuth}
                    />
                    <div className="mt-2 small text-muted">
                      Klik tombol di atas untuk membuka popup login Telegram.
                    </div>
                  </div>
                ) : null}

                {!isTelegramLinked && !siteSettings.telegramUsername ? (
                  <div className="small text-muted mt-2 d-flex align-items-center gap-2">
                    <i className="bi bi-exclamation-octagon text-danger" />
                    Bot Telegram belum dikonfigurasi di server, jadi tautan belum bisa dipakai sekarang.
                  </div>
                ) : null}
              </div>

              <div
                className={`rounded-4 p-3 mb-4 border ${
                  user?.whatsapp
                    ? "bg-success bg-opacity-10 border-success border-opacity-25"
                    : "bg-warning bg-opacity-10 border-warning border-opacity-25"
                }`}
              >
                <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
                  <div>
                    <div className="fw-bold text-dark mb-1">
                      <i className={`bi ${user?.whatsapp ? "bi-whatsapp text-success" : "bi-whatsapp text-warning"} me-2`} />
                      {user?.whatsapp ? "WhatsApp sudah tertaut" : "WhatsApp belum tertaut"}
                    </div>
                    <div className="text-muted small">
                      {user?.whatsapp
                        ? `Akun ini sudah terhubung ke WhatsApp: +${user.whatsapp}.`
                        : "Tautkan WhatsApp Anda agar bisa menanyakan saldo dan riwayat transaksi langsung lewat WhatsApp bot."}
                    </div>
                  </div>
                  <span
                    className={`badge rounded-pill ${
                      user?.whatsapp
                        ? "bg-success text-white"
                        : "bg-warning text-dark"
                    }`}
                  >
                    {user?.whatsapp ? "Tertaut" : "Belum Tertaut"}
                  </span>
                </div>

                <div className="mt-3">
                  {user?.whatsapp ? (
                    <div className="d-flex gap-2 align-items-center">
                      <input
                        type="text"
                        className="form-control form-control-sm border-light bg-white shadow-sm"
                        value={`+${user.whatsapp}`}
                        disabled
                        style={{ borderRadius: "10px", maxWidth: "240px" }}
                      />
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm rounded-3"
                        onClick={handleDisconnectWhatsApp}
                        disabled={linkingWhatsApp}
                      >
                        {linkingWhatsApp ? "Memproses..." : "Putuskan Tautan"}
                      </button>
                    </div>
                  ) : (
                    <div className="d-flex gap-2 align-items-center flex-wrap">
                      <input
                        type="tel"
                        className="form-control form-control-sm border-light bg-white shadow-sm"
                        placeholder="Contoh: 08123456789 atau 628123456789"
                        value={whatsappInput}
                        onChange={(e) => setWhatsappInput(e.target.value)}
                        style={{ borderRadius: "10px", maxWidth: "260px" }}
                      />
                      <button
                        type="button"
                        className="btn btn-warning btn-sm rounded-3 fw-bold text-dark"
                        onClick={handleConnectWhatsApp}
                        disabled={!whatsappInput.trim() || linkingWhatsApp}
                      >
                        {linkingWhatsApp ? "Menghubungkan..." : "Tautkan WhatsApp"}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="row g-3">
                {connectedAccounts.map((account) => {
                  const theme = getConnectedAccountTheme(account.provider);
                  const isBusy = busyAccountProvider === account.provider;
                  const isTelegram = account.provider === "telegram";

                  return (
                    <div key={account.provider} className="col-6 col-lg-4">
                      <div className="kv-connected-account border rounded-4 h-100 p-3">
                        <div className="d-flex justify-content-between align-items-start gap-3">
                          <div className="d-flex align-items-center gap-3">
                            <div
                              className={`rounded-circle d-flex align-items-center justify-content-center ${theme.softClass}`}
                              style={{ width: "44px", height: "44px" }}
                            >
                              <i className={`bi ${getConnectedAccountIconClass(account.provider)} fs-5`} />
                            </div>
                            <div>
                              <div className="fw-bold text-dark">{account.label}</div>
                              <div className="text-muted small">
                                {account.connected
                                  ? account.identifier || "Sudah terhubung ke akun ini."
                                  : "Belum terhubung ke akun ini."}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`badge rounded-pill ${
                              account.connected
                                ? "bg-success bg-opacity-10 text-success border border-success border-opacity-25"
                                : "bg-secondary bg-opacity-10 text-secondary border border-secondary border-opacity-25"
                            }`}
                          >
                            {account.connected ? "Terhubung" : "Belum"}
                          </span>
                        </div>

                        <div className="mt-3 d-flex gap-2 flex-wrap">
                          {account.provider === "credentials" ? (
                            <button type="button" className="btn btn-light rounded-3" disabled>
                              Dipakai untuk login email
                            </button>
                          ) : account.connected ? (
                            <button
                              type="button"
                              className={`btn ${account.disconnectable ? "btn-outline-danger" : "btn-light"} rounded-3`}
                              disabled={isBusy || !account.disconnectable}
                              onClick={() => handleDisconnectProvider(account.provider)}
                            >
                              {isBusy ? "Memproses..." : "Putuskan tautan"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`${theme.buttonClass}`}
                              disabled={
                                isBusy ||
                                Boolean(busyAccountProvider) ||
                                (isTelegram && (!siteSettings.telegramUsername || busyAccountProvider === "telegram"))
                              }
                              onClick={() => handleConnectProvider(account.provider)}
                            >
                              {isBusy ? "Membuka..." : `Hubungkan ${account.label}`}
                            </button>
                          )}
                        </div>

                        {!account.connected && isTelegram && !siteSettings.telegramUsername ? (
                          <div className="text-muted small mt-2">
                            Username bot Telegram belum dikonfigurasi di server.
                          </div>
                        ) : null}

                        {account.connected && !account.disconnectable && account.provider !== "credentials" ? (
                          <div className="text-muted small mt-2">
                            Tautan ini belum bisa dilepas karena akunmu harus tetap punya minimal satu metode login aktif.
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 pt-3 border-top px-1">
                 <div className="d-flex align-items-center gap-2 text-muted" style={{ fontSize: "0.75rem" }}>
                    <i className="bi bi-info-circle" />
                    <span>{getConnectedProvidersSummary(user?.connectedAccounts)}</span>
                 </div>
              </div>
            </div>
          </div>

          <div className="col-12">
            <div className="d-flex align-items-center gap-2 mb-3 px-1">
              <div className="rounded-circle bg-secondary bg-opacity-10 d-flex align-items-center justify-content-center" style={{ width: "32px", height: "32px" }}>
                <i className="bi bi-gear-fill text-muted" />
              </div>
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">
                {copy.profile_preferencesTitle || "Pengaturan & Preferensi"}
              </span>
            </div>
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-3">
              <div className="p-3 rounded-4 bg-light-subtle border border-light">
                <div className="d-flex align-items-start justify-content-between gap-3 flex-wrap mb-4">
                  <div>
                    <h3 className="h6 fw-bold mb-1">{copy.profile_languageTitle || "Bahasa Tampilan"}</h3>
                    <p className="text-muted mb-0" style={{ fontSize: "0.75rem" }}>{copy.profile_languageSubtitle || "Pilih bahasa yang ingin dipakai untuk tampilan akunmu."}</p>
                  </div>
                  <span className="badge bg-white shadow-sm text-success border rounded-pill px-3 py-2 d-flex align-items-center gap-2">
                    <span className="fw-bold">{selectedLanguage === "en" ? "EN" : "ID"}</span>
                  </span>
                </div>

                <form className="mt-2" onSubmit={handleLanguageSave}>
                  <div className="row g-3 align-items-end">
                    <div className="col-12">
                      <div className="d-flex flex-wrap gap-2 justify-content-center">
                        {[
                          { id: "id", label: "ID", flag: "id" },
                          { id: "en", label: "EN", flag: "us" },
                          { id: "ru", label: "RU", flag: "ru" },
                          { id: "ar", label: "AR", flag: "sa" }
                        ].map((lang) => (
                          <button
                            key={lang.id}
                            type="button"
                            className={`btn rounded-4 px-3 py-2 d-flex align-items-center gap-2 transition-all ${
                              selectedLanguage === lang.id
                                ? "btn-success shadow-success scale-105"
                                : "btn-outline-success border-2 opacity-75"
                            }`}
                            disabled={savingLanguage}
                            onClick={() => setSelectedLanguage(lang.id)}
                          >
                            <img 
                              src={`https://flagcdn.com/w40/${lang.flag}.png`} 
                              alt={lang.id} 
                              width="20" 
                              className="rounded-1"
                            />
                            <span className="fw-bold">{lang.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="col-12 mt-4 text-center">
                      <button type="submit" className="kv-btn kv-btn-primary rounded-4 px-5 py-2 w-100" disabled={savingLanguage}>
                        {savingLanguage ? copy.profile_languageSaving || "Menyimpan..." : copy.profile_languageSave || "Simpan Preferensi Bahasa"}
                      </button>
                      <div className="text-muted mt-2" style={{ fontSize: "0.65rem" }}>{copy.profile_languageHelp || "Perubahan akan langsung diterapkan ke halaman yang mendukung multi-bahasa."}</div>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          </div>

          <div className="col-12">
            <div className="d-flex align-items-center gap-2 mb-2 px-1">
              <i className="bi bi-book-half text-primary fw-bold" />
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">
                {copy.profile_tutorialsTitle || "Pusat Tutorial"}
              </span>
            </div>
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-3">
              <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-3">
                <div>
                  <h3 className="h6 fw-bold mb-1">{tutorials.title}</h3>
                  <p className="text-muted small mb-0">{copy.profile_tutorialsSubtitle || tutorials.subtitle}</p>
                </div>
                <Link href="/tutorials" className="btn btn-outline-success rounded-3" scroll={false}>
                  <i className="bi bi-box-arrow-up-right me-2" />
                  {copy.profile_tutorialsViewAll || "Lihat Semua Tutorial"}
                </Link>
              </div>

              <div className="kv-profile-tutorial-grid row g-3">
                {tutorials.items.slice(0, 2).map((item) => (
                  <div key={item.id} className="col-12 col-lg-4">
                    <div className="border rounded-4 h-100 p-3 bg-light-subtle">
                      <div className="d-flex align-items-center gap-2 mb-2">
                        <span className="btn btn-success btn-sm rounded-circle disabled" style={{ width: "36px", height: "36px" }}>
                          <i className={`bi ${item.icon}`} />
                        </span>
                        <h4 className="h6 fw-bold mb-0">{item.title}</h4>
                      </div>
                      <p className="text-muted small mb-3">{item.summary}</p>
                      <ol className="small text-muted ps-3 mb-3">
                        {item.steps.slice(0, 3).map((step) => (
                          <li key={step} className="mb-2">
                            {step}
                          </li>
                        ))}
                      </ol>
                      <Link href="/tutorials" className="btn btn-outline-dark btn-sm rounded-3" scroll={false}>
                        {copy.profile_tutorialsOpen || "Buka Tutorial"}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="col-12">
            <div className="d-flex align-items-center gap-2 mb-2 px-1">
              <i className="bi bi-shield-lock-fill text-danger fw-bold" />
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">
                {copy.profile_loginHistoryTitle || "Riwayat Login & Keamanan"}
              </span>
            </div>
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-3">
              <p className="text-muted small mb-3">Daftar login terakhir akun kamu untuk memastikan keamanan.</p>
              {loadingHistory ? (
                <div className="p-2">
                  <TableSkeleton rows={5} columns={3} />
                </div>
              ) : loginHistory.length === 0 ? (
                <div className="text-center py-3 text-muted small">Belum ada riwayat login tercatat.</div>
              ) : (
                 <div className="list-group list-group-flush">
                   {loginHistory.slice(0, 5).map((log) => {
                     const icon = getLoginHistoryIcon(log);

                     return (
                       <div key={log.id} className="list-group-item px-0 py-2 border-light d-flex align-items-center gap-3">
                         <div
                           className="rounded-circle overflow-hidden border bg-light d-flex align-items-center justify-content-center flex-shrink-0"
                           style={{ width: "40px", height: "40px" }}
                         >
                           { }
                           <img
                             src={icon.src}
                             alt={icon.alt}
                             className="w-100 h-100 object-fit-cover"
                             loading="lazy"
                             decoding="async"
                             onError={(event) => {
                               event.currentTarget.onerror = null;
                               event.currentTarget.src = "/login-history/default.png";
                             }}
                           />
                         </div>
                         <div className="flex-grow-1 overflow-hidden">
                           <div className="fw-bold small text-truncate">Login via {getLoginProviderLabel(log.provider)}</div>
                           <div className="text-muted text-truncate" style={{ fontSize: "0.75rem" }}>{getLoginHistorySummary(log)}</div>
                         </div>
                         <div className="text-end flex-shrink-0">
                           <div className="text-dark small" style={{ fontSize: "0.75rem" }}>{formatDate(log.timestamp, locale)}</div>
                         </div>
                       </div>
                     );
                   })}
                 </div>
              )}
            </div>
          </div>

          <div className="col-12 mb-4">
            <div className="d-flex align-items-center gap-2 mb-3 px-1">
              <div className="rounded-circle bg-warning bg-opacity-10 d-flex align-items-center justify-content-center" style={{ width: "32px", height: "32px" }}>
                <i className="bi bi-lightning-charge-fill text-warning" />
              </div>
              <span className="fw-bold text-muted small text-uppercase letter-spacing-1">
                {copy.profile_actionsTitle || "Aksi Cepat"}
              </span>
            </div>
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white p-3">
              <div className="kv-profile-action-grid d-grid gap-2">
                <Link href="/dashboard" className="btn btn-success py-2 fw-bold shadow-sm rounded-3" scroll={false}>
                  <i className="bi bi-phone-fill me-2" />
                  {copy.profile_openDashboard || "Buka Dashboard"}
                </Link>
                <Link href="/topup" className="btn btn-outline-success py-2 fw-bold rounded-3" scroll={false}>
                  <i className="bi bi-wallet2 me-2" />
                  {copy.profile_openTopup || "Isi Saldo"}
                </Link>
                <Link href="/orders" className="btn btn-outline-primary py-2 fw-bold rounded-3" scroll={false}>
                  <i className="bi bi-clock-history me-2" />
                  {copy.profile_openOrders || copy.nav_history || copy.dashboard_historyTitle || "Riwayat Order"}
                </Link>
                <Link href="/tutorials" className="btn btn-outline-dark py-2 fw-bold rounded-3" scroll={false}>
                  <i className="bi bi-book-half me-2" />
                  {copy.profile_openTutorials || "Buka Tutorial"}
                </Link>
                <Link
                  href={normalizedRole === "reseller" ? "/reseller" : "/upreseller"}
                  className={`btn py-2 fw-bold rounded-3 ${normalizedRole === "reseller" ? "btn-outline-warning" : "btn-warning text-dark"}`}
                  scroll={false}
                >
                  <i className="bi bi-key-fill me-2" />
                  {normalizedRole === "reseller" ? "Dashboard Reseller" : "Up Reseller"}
                </Link>
                <div className="border-top my-2"></div>
                <button type="button" className="btn btn-danger py-2 fw-bold shadow-sm rounded-3" onClick={handleLogout} disabled={loggingOut}>
                  <i className="bi bi-box-arrow-right me-2" />
                  {loggingOut ? "Loading..." : copy.profile_logout || "Keluar Akun"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      </main>

      <AppBottomNav active="/profile" user={user} />
    </div>
  );
}
