"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import AppBottomNav from "@/components/AppBottomNav";
import { AUTH_ME_QUERY_KEY } from "@/lib/query-keys";
import StatusPage from "@/components/StatusPage";
import useSiteSettings from "@/hooks/useSiteSettings";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { useJsonLdSchemas } from "@/hooks/useJsonLdSchema";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { normalizePurchaseRecord } from "@/lib/purchase-status";
import { getLocale, getUiCopy } from "@/lib/ui-copy";
import { generateBreadcrumbSchema, generateProductSchema, generateAggregateRatingSchema } from "@/lib/schema-generator";
import {
  showConfirmAlert,
  showErrorAlert,
  showSuccessAlert
} from "@/lib/sweetalert";

function formatDate(value, locale = "id-ID") {
  const normalizedLocale = String(locale || "id-ID").toLowerCase();
  const isIndonesian = normalizedLocale.startsWith("id");

  return new Date(value).toLocaleString(locale, {
    dateStyle: isIndonesian ? "long" : "medium",
    timeStyle: "short"
  });
}

function humanizeProvider(provider, anyLabel = "Any Operator") {
  const value = String(provider || "").trim();
  if (!value) {
    return "-";
  }

  if (value === "any") {
    return anyLabel;
  }

  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function statusLabel(status, copy) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "received") {
    return copy.dashboard_otpReceived || "OTP masuk";
  }
  if (normalized === "completed") {
    return copy.dashboard_finished || "Selesai";
  }
  if (normalized === "cancelled" || normalized === "canceled") {
    return copy.dashboard_cancelled || "Dibatalkan";
  }
  if (normalized === "failed") {
    return copy.dashboard_failed || "Gagal";
  }
  return copy.dashboard_waitingOtp || "Menunggu OTP";
}

function statusClass(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "received" || normalized === "completed") {
    return "kv-badge kv-badge-success";
  }
  if (normalized === "failed" || normalized === "cancelled" || normalized === "canceled") {
    return "kv-badge kv-badge-danger";
  }
  return "kv-badge kv-badge-warning";
}

function formatElapsedTime(value, locale = "id-ID", endValue = null) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    return "-";
  }

  const isIndonesian = String(locale || "").toLowerCase().startsWith("id");
  const endTimestamp = endValue ? new Date(endValue).getTime() : Date.now();
  const totalSeconds = Math.max(0, Math.floor((endTimestamp - timestamp) / 1000));
  if (totalSeconds < 5) {
    return isIndonesian ? "Baru saja" : "Just now";
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];

  if (hours > 0) {
    parts.push(isIndonesian ? `${hours} jam` : `${hours} hour${hours > 1 ? "s" : ""}`);
  }
  if (minutes > 0) {
    parts.push(isIndonesian ? `${minutes} menit` : `${minutes} minute${minutes > 1 ? "s" : ""}`);
  }
  if (hours === 0 && seconds > 0) {
    parts.push(isIndonesian ? `${seconds} detik` : `${seconds} second${seconds > 1 ? "s" : ""}`);
  }

  return parts.slice(0, 2).join(" ");
}

function getStatusGuideDescription(purchase, copy, locale = "id-ID", mounted = false) {
  const status = String(purchase?.status || "").toLowerCase();
  if (status === "received" || status === "completed") {
    return copy.dashboard_statusGuideReceived || "OTP sudah masuk. Salin kode lalu lanjut verifikasi di aplikasi tujuan.";
  }
  if (status === "canceled" || status === "cancelled") {
    return copy.dashboard_statusGuideCancelled || "Order sudah berhenti diproses. Jika memenuhi syarat, saldo sudah dikembalikan ke akun.";
  }
  if (status === "failed") {
    return copy.dashboard_statusGuideFailed || "Order gagal diproses. Silakan order ulang atau pilih layanan lain.";
  }
  if (!mounted) {
    return copy.dashboard_statusGuideWatching || "Sistem cek ke provider tiap 5 detik selama OTP belum masuk.";
  }

  const createdAt = new Date(purchase?.createdAt || "").getTime();
  const endTimestamp = ["waiting", "pending", "active"].includes(status) ? Date.now() : new Date(purchase?.updatedAt || purchase?.createdAt).getTime();
  const ageMs = Number.isFinite(createdAt) ? Math.max(0, endTimestamp - createdAt) : 0;

  if (ageMs < 60_000) {
    return copy.dashboard_statusGuideFresh || "Order baru dibuat. OTP biasanya masuk dalam 1-3 menit pertama.";
  }
  if (ageMs >= 4 * 60_000) {
    return copy.dashboard_statusGuideLate || "Sudah mendekati 5 menit. Jika OTP belum masuk, sistem akan mencoba cancel dan refund otomatis.";
  }
  return copy.dashboard_statusGuideNormal || "Masih dalam estimasi normal. Tunggu sebentar, halaman ini sync otomatis tanpa reload manual.";
}

function getOrderChecklistItems(purchase, copy, locale = "id-ID", mounted = false) {
  const status = String(purchase?.status || "").toLowerCase();

  if (status === "received" || status === "completed") {
    return [
      {
        tone: "done",
        icon: "bi-check2",
        title: copy.dashboard_otpReceived || "OTP masuk",
        detail: copy.dashboard_statusGuideReceived || "OTP sudah masuk. Salin kode lalu lanjut verifikasi di aplikasi tujuan."
      },
      {
        tone: "done",
        icon: "bi-arrow-repeat",
        title: copy.dashboard_autoRefreshLabel || "Auto refresh",
        detail: copy.dashboard_autoRefreshDetail || "Halaman orders sinkron otomatis saat aktif, jadi kamu tidak perlu reload manual."
      }
    ];
  }

  if (status === "canceled" || status === "cancelled") {
    const items = [
      {
        tone: "warn",
        icon: "bi-x-circle",
        title: copy.dashboard_cancelled || "Dibatalkan",
        detail: "Order dibatalkan secara otomatis. Saldo Anda telah dikembalikan sepenuhnya ke akun."
      }
    ];

    if (purchase.refundedAt) {
      items.push({
        tone: "done",
        icon: "bi-wallet2",
        title: "Refund Berhasil",
        detail: `Saldo sebesar Rp ${Number(purchase.refundAmount || purchase.price || 0).toLocaleString("id-ID")} telah masuk kembali ke akun Anda.`
      });
    }

    items.push({
      tone: "",
      icon: "bi-arrow-repeat",
      title: copy.dashboard_autoRefreshLabel || "Auto refresh",
      detail: copy.dashboard_autoRefreshDetail || "Halaman orders sinkron otomatis saat aktif, jadi kamu tidak perlu reload manual."
    });

    return items;
  }

  if (status === "failed") {
    const items = [
      {
        tone: "warn",
        icon: "bi-exclamation-triangle",
        title: copy.dashboard_failed || "Gagal",
        detail: "Order gagal diproses. Saldo otomatis dikembalikan ke akun Anda."
      }
    ];

    if (purchase.refundedAt) {
      items.push({
        tone: "done",
        icon: "bi-wallet2",
        title: "Refund Berhasil",
        detail: `Saldo sebesar Rp ${Number(purchase.refundAmount || purchase.price || 0).toLocaleString("id-ID")} telah dikembalikan.`
      });
    }

    return items;
  }

  const createdAt = new Date(purchase?.createdAt || "").getTime();
  const endTimestamp = ["waiting", "pending", "active"].includes(status) ? Date.now() : new Date(purchase?.updatedAt || purchase?.createdAt).getTime();
  const ageMs = Number.isFinite(createdAt) ? Math.max(0, endTimestamp - createdAt) : 0;
  const isNearLimit = mounted && ageMs >= 4 * 60_000;

  return [
    {
      tone: "done",
      icon: "bi-broadcast",
      title: copy.dashboard_statusGuideTitle || "Update status order",
      detail: copy.dashboard_statusGuideWatching || "Sistem cek ke provider tiap 5 detik selama OTP belum masuk."
    },
    {
      tone: isNearLimit ? "warn" : "",
      icon: isNearLimit ? "bi-exclamation-triangle" : "bi-clock",
      title: copy.dashboard_etaLabel || "Estimasi OTP",
      detail: getStatusGuideDescription(purchase, copy, locale, mounted)
    },
    {
      tone: "",
      icon: "bi-arrow-repeat",
      title: copy.dashboard_autoRefreshLabel || "Auto refresh",
      detail: copy.dashboard_autoRefreshDetail || "Halaman orders sinkron otomatis saat aktif, jadi kamu tidak perlu reload manual."
    }
  ];
}

function hasDeliveredOtp(purchase) {
  const status = String(purchase?.status || "").toLowerCase();
  return (status === "received" || status === "completed") && Boolean(String(purchase?.otpCode || purchase?.sms || "").trim());
}

function getOtpNoticeCopyValue(purchase) {
  return String(purchase?.otpCode || purchase?.sms || "").trim();
}

function getOtpNoticeCopyLabel(purchase, copy) {
  return purchase?.otpCode
    ? copy.dashboard_copyOtp || "Salin OTP"
    : copy.dashboard_copySms || "Salin SMS";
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

function canCancelOrder(status, source = "") {
  const normalizedSource = String(source || "").toLowerCase();
  if (normalizedSource === "oceansim") {
    return false;
  }

  const normalized = String(status || "").toLowerCase();
  return normalized === "waiting" || normalized === "pending" || normalized === "active";
}

function canCheckOrderStatus(status) {
  const normalized = String(status || "").toLowerCase();
  return normalized === "waiting" || normalized === "pending" || normalized === "active";
}

function OrdersPageSkeleton({ showBottomNav = true }) {
  return (
    <div className="kv-user-app kv-orders-page kv-has-bottom-nav" aria-busy="true" aria-live="polite">
      <header className="kv-dep-header px-4 py-5 shadow-sm border-bottom mb-4">
        <div className="row align-items-center">
          <div className="col-auto">
            <div className="kv-skeleton kv-skeleton-circle" style={{ width: "42px", height: "42px" }} />
          </div>
          <div className="col">
            <div className="kv-skeleton kv-skeleton-text" style={{ width: "190px", height: "20px", marginBottom: "8px" }} />
            <div className="kv-skeleton kv-skeleton-text" style={{ width: "74%", height: "12px", marginBottom: 0 }} />
          </div>
        </div>
      </header>

      <main>
        <section className="kv-section">
          <div className="kv-section-title">
            <span className="kv-skeleton kv-skeleton-circle" style={{ width: "18px", height: "18px" }} />
            <span className="kv-skeleton" style={{ width: "220px", height: "12px", borderRadius: "999px" }} />
          </div>
          <div className="kv-card kv-card-padded kv-skeleton-item">
            <div className="kv-skeleton kv-skeleton-text" style={{ width: "38%", height: "18px", marginBottom: "12px" }} />
            <div className="kv-skeleton" style={{ width: "100%", height: "54px", borderRadius: "12px", marginBottom: "10px" }} />
            <div className="kv-skeleton" style={{ width: "100%", height: "54px", borderRadius: "12px", marginBottom: "10px" }} />
            <div className="kv-skeleton" style={{ width: "72%", height: "54px", borderRadius: "12px" }} />
          </div>
        </section>

        <section className="kv-section kv-section-last">
          <div className="kv-section-title">
            <span className="kv-skeleton kv-skeleton-circle" style={{ width: "18px", height: "18px" }} />
            <span className="kv-skeleton" style={{ width: "180px", height: "12px", borderRadius: "999px" }} />
          </div>
          <div className="kv-card kv-card-padded">
            <div className="kv-history-list">
              {Array.from({ length: 4 }, (_, index) => (
                <article key={`orders-skeleton-${index}`} className="kv-history-item kv-history-item-wide kv-skeleton-item">
                  <div className="kv-history-icon kv-skeleton kv-skeleton-circle" style={{ width: "36px", height: "36px" }} />
                  <div className="kv-history-copy">
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "72%", height: "13px" }} />
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "44%", height: "11px", marginTop: "4px" }} />
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "56%", height: "10px", marginTop: "8px", marginBottom: 0 }} />
                  </div>
                  <div className="kv-history-side">
                    <div className="kv-skeleton" style={{ width: "96px", height: "22px", borderRadius: "999px" }} />
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "84px", height: "12px", marginBottom: 0 }} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {showBottomNav ? <AppBottomNav active="/orders" user={null} /> : null}
    </div>
  );
}

function OrdersPageContent() {
  const router = useRouter();
  const siteSettings = useSiteSettings();
  const maintenanceStatus = useMaintenanceStatus();
  const copy = getUiCopy(siteSettings.language);
  const locale = getLocale(siteSettings.language);
  const anyOperatorLabel = copy.dashboard_anyOperator || "Any Operator";

  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [purchases, setPurchases] = useState([]);
  const [checkingOrderId, setCheckingOrderId] = useState("");
  const [cancelingOrderId, setCancelingOrderId] = useState("");
  const [ratingOrder, setRatingOrder] = useState(null);
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const [otpNotice, setOtpNotice] = useState(null);
  const [copiedNoticeOrderId, setCopiedNoticeOrderId] = useState("");
  const [copiedText, setCopiedText] = useState("");
  const [mounted, setMounted] = useState(false);
  const [showPasswordMap, setShowPasswordMap] = useState({});
  const purchasesRef = useRef(purchases);
  const previousPurchasesRef = useRef(new Map());
  const noticeTrackingReadyRef = useRef(false);
  const seenOtpNoticeRef = useRef(new Set());
  const copyNoticeResetRef = useRef(null);
  const syncInFlightRef = useRef(false);
  const lastSyncAtRef = useRef(0);
  const hasShownSuspendedRef = useRef(false);
  const normalizedPurchases = useMemo(
    () => purchases.map((item) => normalizePurchaseRecord(item)),
    [purchases]
  );

  // JSON-LD Schema injection for SEO
  const ordersBreadcrumbSchema = useMemo(
    () => ({
      "breadcrumb": generateBreadcrumbSchema([
        { name: "Home", url: "/" },
        { name: "Dashboard", url: "/dashboard" },
        { name: "Orders & History", url: "/orders" }
      ])
    }),
    []
  );

  // Generate product schemas for all purchases
  const purchasesSchemas = useMemo(() => {
    const schemas = {};
    normalizedPurchases.forEach((purchase, index) => {
      schemas[`purchase-${index}`] = generateProductSchema({
        name: purchase.serviceName,
        description: `Order ${purchase.orderId} - Status: ${purchase.status}`,
        price: purchase.price,
        priceCurrency: "IDR",
        url: `/orders`,
        image: purchase.image || undefined,
        availability: purchase.status === "completed" ? "InStock" : "OutOfStock"
      });
    });
    return schemas;
  }, [normalizedPurchases]);

  // Generate aggregate rating schema
  const aggregateRatingSchema = useMemo(
    () => {
      const completedPurchases = normalizedPurchases.filter((purchase) => {
        return (purchase.status === "completed" || purchase.status === "received") && purchase.rating;
      });
      if (completedPurchases.length === 0) return {};

      const totalRating = completedPurchases.reduce((sum, p) => sum + (p.rating || 0), 0);
      const avgRating = (totalRating / completedPurchases.length).toFixed(1);

      return {
        "aggregate-rating": generateAggregateRatingSchema({
          name: "Virtual Number OTP Service",
          ratingValue: parseFloat(avgRating),
          reviewCount: completedPurchases.length
        })
      };
    },
    [normalizedPurchases]
  );

  // Combine all schemas
  const allSchemas = useMemo(
    () => ({ ...ordersBreadcrumbSchema, ...purchasesSchemas, ...aggregateRatingSchema }),
    [ordersBreadcrumbSchema, purchasesSchemas, aggregateRatingSchema]
  );

  useJsonLdSchemas(allSchemas);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      const raw = window.sessionStorage.getItem("orders:otp-notice-seen");
      if (raw) {
        seenOtpNoticeRef.current = new Set(JSON.parse(raw));
      }
    } catch {
      seenOtpNoticeRef.current = new Set();
    }

    return () => {
      if (copyNoticeResetRef.current) {
        window.clearTimeout(copyNoticeResetRef.current);
      }
    };
  }, []);

  useEffect(() => {
    purchasesRef.current = normalizedPurchases;
  }, [normalizedPurchases]);

  const persistSeenOtpNotices = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      window.sessionStorage.setItem(
        "orders:otp-notice-seen",
        JSON.stringify(Array.from(seenOtpNoticeRef.current))
      );
    } catch {
    }
  }, []);

  const markOtpNoticeSeen = useCallback((orderId) => {
    const normalizedOrderId = String(orderId || "").trim();
    if (!normalizedOrderId) {
      return;
    }

    seenOtpNoticeRef.current.add(normalizedOrderId);
    persistSeenOtpNotices();
  }, [persistSeenOtpNotices]);

  const dismissOtpNotice = useCallback(() => {
    setOtpNotice(null);
    setCopiedNoticeOrderId("");
  }, []);

  const openOtpNotice = useCallback((purchase, { remember = true } = {}) => {
    const normalizedPurchase = normalizePurchaseRecord(purchase);
    const normalizedOrderId = String(normalizedPurchase.orderId || "").trim();
    if (!normalizedOrderId) {
      return;
    }

    if (remember) {
      markOtpNoticeSeen(normalizedOrderId);
    }

    setOtpNotice(normalizedPurchase);
    setCopiedNoticeOrderId("");
  }, [markOtpNoticeSeen]);

  const openRatingPrompt = useCallback((purchase) => {
    if (!purchase) {
      return;
    }

    setRatingOrder(normalizePurchaseRecord(purchase));
    setRatingValue(5);
    setRatingComment("");
    setOtpNotice(null);
    setCopiedNoticeOrderId("");
  }, []);

  const handleCopyNoticeValue = useCallback(async (purchase) => {
    const normalizedPurchase = normalizePurchaseRecord(purchase);
    const value = getOtpNoticeCopyValue(normalizedPurchase);
    if (!value) {
      return;
    }

    const copied = await copyTextToClipboard(value);
    if (!copied) {
      await showErrorAlert("Gagal menyalin", "Browser tidak mengizinkan penyalinan otomatis.");
      return;
    }

    setCopiedNoticeOrderId(String(normalizedPurchase.orderId || ""));
    if (copyNoticeResetRef.current) {
      window.clearTimeout(copyNoticeResetRef.current);
    }
    copyNoticeResetRef.current = window.setTimeout(() => {
      setCopiedNoticeOrderId("");
    }, 1800);
  }, []);

  const handleCopyToClipboard = useCallback(async (text, key) => {
    const success = await copyTextToClipboard(text);
    if (success) {
      setCopiedText(key);
      setTimeout(() => setCopiedText(""), 2000);
    }
  }, []);

  async function submitRating(event) {
    event.preventDefault();
    if (!ratingOrder) {
      return;
    }

    const submittedOrderId = String(ratingOrder.orderId || "").trim();
    setRatingSubmitting(true);
    try {
      const response = await fetch("/api/purchase/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: ratingOrder.orderId,
          rating: ratingValue,
          comment: ratingComment
        })
      });
      const data = await response.json();
      if (!response.ok) {
        await showErrorAlert(copy.dashboard_ratingFail || "Gagal beri rating", data.message || copy.dashboard_ratingFailMsg || "Gagal menyimpan rating.");
        return;
      }
      await showSuccessAlert(copy.dashboard_ratingSuccess || "Terima kasih!", copy.dashboard_ratingSuccessMsg || "Rating kamu sangat berharga bagi kami.");

      setRatingOrder(null);
      if (submittedOrderId && String(otpNotice?.orderId || "") === submittedOrderId) {
        setOtpNotice(null);
      }

      setRatingComment("");
      loadData({ silent: true, force: true });
    } catch (error) {
      await showErrorAlert("Terjadi kesalahan", "Koneksi terputus.");
    } finally {
      setRatingSubmitting(false);
    }
  }

  const loadData = useCallback(async ({ silent = false, force = false } = {}) => {
    if (syncInFlightRef.current) {
      return;
    }

    if (typeof document !== "undefined" && document.hidden && !force) {
      return;
    }

    const now = Date.now();
    if (silent && !force && now - lastSyncAtRef.current < 10000) {
      return;
    }

    if (!silent) {
      setLoading(true);
    }
    syncInFlightRef.current = true;

    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });

      if (response.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }


      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        if (!silent) {
          await showErrorAlert(copy.dashboard_loadDataFail || "Gagal memuat", data.message || "Gagal memuat akun.");
        }
        return;
      }

      const userData = data.user || null;
      setUser(userData);
      
      // SYNC: Update react-query cache so other components (like NavBar) see the new balance immediately
      if (userData) {
        queryClient.setQueryData(AUTH_ME_QUERY_KEY, userData);
      }
      
      setPurchases(Array.isArray(data.purchases) ? data.purchases : []);
      lastSyncAtRef.current = Date.now();

      // Check if user is suspended
      if (
        userData &&
        String(userData.status || "").toLowerCase() === "suspended" &&
        !hasShownSuspendedRef.current
      ) {
        hasShownSuspendedRef.current = true;
        await showErrorAlert(
          "Akun Disuspend",
          `${userData.suspensionReason || "Akun Anda telah disuspend."}\n\nHubungi dukungan pelanggan untuk informasi lebih lanjut.`
        );
        // Redirect to dashboard
        setTimeout(() => router.replace("/dashboard", { scroll: false }), 2000);
      }
    } catch (error) {
      if (!silent) {
        await showErrorAlert("Terjadi kesalahan", copy.dashboard_loadDataError || "Terjadi kesalahan saat memuat halaman.");
      }
    } finally {
      syncInFlightRef.current = false;
      if (!silent) {
        setLoading(false);
      }
    }
  }, [copy.dashboard_loadDataError, copy.dashboard_loadDataFail, router]);

  useEffect(() => {
    loadData({ force: true });
  }, [loadData]);

  const activePurchase = useMemo(
    () =>
      normalizedPurchases.find((item) =>
        ["waiting", "pending", "active", "received"].includes(String(item.status || "").toLowerCase())
      ) ||
      normalizedPurchases[0] ||
      null,
    [normalizedPurchases]
  );
  const activePurchaseChecklist = useMemo(
    () => (activePurchase ? getOrderChecklistItems(activePurchase, copy, locale, mounted) : []),
    [activePurchase, copy, locale, mounted]
  );
  const activePurchaseStatus = String(activePurchase?.status || "").toLowerCase();
  const activePurchaseDelivered = activePurchaseStatus === "received" || activePurchaseStatus === "completed";
  const activePurchaseCancelled = activePurchaseStatus === "canceled" || activePurchaseStatus === "cancelled";
  const canPromptActivePurchaseRating = useMemo(() => {
    if (!activePurchase) {
      return false;
    }

    return hasDeliveredOtp(activePurchase) && !activePurchase.rating;
  }, [activePurchase]);
  const hasPendingPurchase = useMemo(
    () => normalizedPurchases.some((item) => canCheckOrderStatus(item.status)),
    [normalizedPurchases]
  );

  useEffect(() => {
    const snapshot = new Map(
      normalizedPurchases.map((purchase) => [
        String(purchase.orderId || ""),
        {
          orderId: purchase.orderId,
          status: purchase.status,
          otpCode: purchase.otpCode,
          sms: purchase.sms,
          rating: purchase.rating
        }
      ])
    );

    if (!noticeTrackingReadyRef.current) {
      previousPurchasesRef.current = snapshot;
      noticeTrackingReadyRef.current = true;
      return;
    }

    let nextNotice = null;
    for (const purchase of normalizedPurchases) {
      const normalizedOrderId = String(purchase.orderId || "").trim();
      if (!normalizedOrderId || seenOtpNoticeRef.current.has(normalizedOrderId)) {
        continue;
      }

      const previous = previousPurchasesRef.current.get(normalizedOrderId);
      const isDeliveredNow = hasDeliveredOtp(purchase);
      const wasDeliveredBefore = hasDeliveredOtp(previous);
      const otpChanged = Boolean(previous) && String(previous?.otpCode || "") !== String(purchase?.otpCode || "");
      const smsChanged = Boolean(previous) && String(previous?.sms || "") !== String(purchase?.sms || "");

      if (isDeliveredNow && (!wasDeliveredBefore || otpChanged || smsChanged)) {
        nextNotice = purchase;
        break;
      }
    }

    previousPurchasesRef.current = snapshot;

    if (nextNotice) {
      openOtpNotice(nextNotice);
    }
  }, [normalizedPurchases, openOtpNotice]);

  useEffect(() => {
    if (!otpNotice) {
      return;
    }

    const latestPurchase = normalizedPurchases.find((item) => {
      return String(item.orderId || "") === String(otpNotice.orderId || "");
    });

    if (!latestPurchase || latestPurchase.rating) {
      setOtpNotice(null);
      setCopiedNoticeOrderId("");
      return;
    }

    if (
      latestPurchase.status !== otpNotice.status ||
      latestPurchase.otpCode !== otpNotice.otpCode ||
      latestPurchase.sms !== otpNotice.sms
    ) {
      setOtpNotice(latestPurchase);
    }
  }, [normalizedPurchases, otpNotice]);

  const refreshOrderStatus = useCallback(async (orderId, silent = false) => {
    if (!orderId) {
      return;
    }


    if (!silent) {
      setCheckingOrderId(String(orderId));
    }



    try {
      const response = await fetch(`/api/purchase/status?orderId=${encodeURIComponent(orderId)}`, {
        cache: "no-store"
      });
      const data = (await parseJsonResponse(response)) || {};

      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }


        if (!silent) {
          await showErrorAlert(copy.dashboard_checkStatusFail || "Gagal cek status OTP", formatApiErrorMessage(data, "Gagal mengecek status OTP."));
        }
        return;
      }


      const purchaseStatus = String(data.purchase?.status || "").toLowerCase();


      setPurchases((prev) => {
        const next = [...prev];
        const index = next.findIndex((item) => String(item.orderId) === String(data.purchase?.orderId));
        if (index >= 0) {
          next[index] = data.purchase;
        } else if (data.purchase) {
          next.unshift(data.purchase);
        }
        return next;
      });

      if (purchaseStatus === "received") {
        openOtpNotice(data.purchase);
      }

    } catch (error) {
      if (!silent) {
        await showErrorAlert("Terjadi kesalahan", copy.dashboard_checkStatusFail || "Terjadi kesalahan saat mengecek status OTP.");
      }
    } finally {

      if (!silent) {
        setCheckingOrderId("");
      }
    }
  }, [copy.dashboard_checkStatusFail, openOtpNotice, router]);

  async function cancelOrder(orderId) {
    const normalizedOrderId = String(orderId || "").trim();
    if (!normalizedOrderId) return;

    const targetPurchase = normalizedPurchases.find((item) => String(item.orderId) === normalizedOrderId);
    if (!targetPurchase) {
      await showErrorAlert("Order tidak ditemukan", "Order yang dipilih tidak ditemukan.");
      return;
    }

    if (!canCancelOrder(targetPurchase.status, targetPurchase.source)) {
      await showErrorAlert("Cancel OTP ditolak", "Order ini tidak bisa dibatalkan.");
      return;
    }

    const confirm = await showConfirmAlert({
      title: copy.dashboard_cancelOtpConfirmTitle || "Batalkan OTP?",
      text: copy.dashboard_cancelOtpConfirmText || "Order akan dibatalkan ke provider dan saldo akan dikembalikan jika memenuhi syarat.",
      confirmButtonText: copy.dashboard_cancelOtpConfirmBtn || "Ya, Batalkan",
      cancelButtonText: copy.dashboard_cancelOtpCancelBtn || "Kembali"
    });

    if (!confirm?.isConfirmed) return;

    setCancelingOrderId(normalizedOrderId);

    try {
      const response = await fetch("/api/purchase/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: normalizedOrderId })
      });
      const data = (await parseJsonResponse(response)) || {};

      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }

        const errorMessage = formatApiErrorMessage(data, "Gagal membatalkan order OTP.");
        await showErrorAlert("Cancel OTP gagal", errorMessage);
        return;
      }

      setPurchases((prev) => {
        const next = [...prev];
        const index = next.findIndex((item) => String(item.orderId) === normalizedOrderId);

        if (data.purchase) {
          if (index >= 0) {
            next[index] = data.purchase;
          } else {
            next.unshift(data.purchase);
          }
        }
        return next;
      });

      setTimeout(() => {
        loadData({ silent: true, force: true });
      }, 1000);

      await showSuccessAlert(copy.dashboard_cancelSuccess || "Cancel berhasil", data.message || "Order OTP berhasil dibatalkan.");
    } catch (error) {
      await showErrorAlert("Terjadi kesalahan", copy.dashboard_cancelFail || "Terjadi kesalahan saat membatalkan order OTP.");
    } finally {
      setCancelingOrderId("");
    }
  }


  useEffect(() => {
    let active = true;
    let timerId = null;
    let autoCheckInterval = null;
    let autoCancelCheckInterval = null;

    const AUTO_CHECK_INTERVAL = 5000; // Check every 5 seconds
    const AUTO_CANCEL_DELAY = 5 * 60 * 1000; // 5 minutes in milliseconds
    const AUTO_CANCEL_CHECK_INTERVAL = 10000; // Check auto-cancel eligibility every 10 seconds

    const checkAllPending = async () => {
      if (!active) return;

      const pendingPurchases = purchasesRef.current
        .filter((item) => ["waiting", "pending", "active"].includes(String(item.status || "").toLowerCase()))
        .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)); // FIFO: Oldest first

      if (pendingPurchases.length > 0) {


        // Check one by one sequentially
        for (const purchase of pendingPurchases) {
          if (!active) break;
          await refreshOrderStatus(purchase.orderId, true);

          // Add a small delay between each check to be truly "one by one"
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }


      // Schedule next poll even if no pending found, or just if still active
      if (active) {
        autoCheckInterval = setTimeout(checkAllPending, AUTO_CHECK_INTERVAL);
      }
    };

    const checkAutoCancel = async () => {
      if (!active) return;

      const now = Date.now();
      const purchasesToCancel = purchasesRef.current.filter((item) => {
        const createdAt = new Date(item.createdAt).getTime();
        const elapsedTime = now - createdAt;
        const isWaiting = ["waiting", "pending", "active"].includes(String(item.status || "").toLowerCase());
        return isWaiting && elapsedTime > AUTO_CANCEL_DELAY;
      });

      if (purchasesToCancel.length > 0) {


        for (const purchase of purchasesToCancel) {
          if (!active) break;

          const createdAt = new Date(purchase.createdAt).getTime();


          try {
            const response = await fetch("/api/purchase/cancel", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ orderId: purchase.orderId })
            });
            const data = (await parseJsonResponse(response)) || {};

            if (response.ok) {
              setPurchases((prev) => {

                const next = [...prev];
                const index = next.findIndex((item) => String(item.orderId) === String(purchase.orderId));
                if (index >= 0) {
                  next[index] = data.purchase;
                }
                return next;
              });

              // IMPORTANT: Refresh user data including balance after auto-cancel refund
              // This ensures the balance display is updated with the refunded amount
              setTimeout(() => {
                loadData({ silent: true, force: true });
              }, 500);
            }
          } catch (error) {
          }

        }
      }

      if (active) {
        autoCancelCheckInterval = setTimeout(checkAutoCancel, AUTO_CANCEL_CHECK_INTERVAL);
      }
    };

    // Initial check
    checkAllPending();
    checkAutoCancel();

    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
      if (autoCheckInterval) clearTimeout(autoCheckInterval);
      if (autoCancelCheckInterval) clearTimeout(autoCancelCheckInterval);
    };
  }, [refreshOrderStatus]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }

    let active = true;
    let syncTimerId = null;
    const refreshIntervalMs = hasPendingPurchase ? 15000 : 45000;

    const scheduleNextRefresh = () => {
      if (!active) {
        return;
      }

      if (syncTimerId) {
        window.clearTimeout(syncTimerId);
      }

      syncTimerId = window.setTimeout(async () => {
        if (!active) {
          return;
        }

        if (!document.hidden && !ratingOrder && !ratingSubmitting && !checkingOrderId && !cancelingOrderId) {
          await loadData({ silent: true });
        }

        scheduleNextRefresh();
      }, refreshIntervalMs);
    };

    const syncNow = async () => {
      if (!active || document.hidden || ratingOrder || ratingSubmitting || checkingOrderId || cancelingOrderId) {
        return;
      }

      await loadData({ silent: true, force: true });
      scheduleNextRefresh();
    };

    scheduleNextRefresh();
    document.addEventListener("visibilitychange", syncNow);
    window.addEventListener("focus", syncNow);

    return () => {
      active = false;
      if (syncTimerId) {
        window.clearTimeout(syncTimerId);
      }
      document.removeEventListener("visibilitychange", syncNow);
      window.removeEventListener("focus", syncNow);
    };
  }, [cancelingOrderId, checkingOrderId, hasPendingPurchase, loadData, ratingOrder, ratingSubmitting]);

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

  if (loading) {
    return <OrdersPageSkeleton showBottomNav />;
  }

  return (
    <div className="kv-user-app kv-orders-page kv-has-bottom-nav">
      <header className="kv-dep-header px-4 py-5 shadow-sm border-bottom mb-4">
        <div className="row align-items-center">
          <div className="col-auto">
            <Link href="/dashboard" className="btn btn-light rounded-circle shadow-sm d-flex align-items-center justify-content-center" style={{ width: "45px", height: "45px" }} aria-label="Kembali ke dashboard" scroll={false}>
              <i className="bi bi-arrow-left fs-5" />
            </Link>
          </div>
          <div className="col">
            <h1 className="h3 mb-1 fw-extrabold text-white">{copy.nav_history || "Riwayat Order"}</h1>
            <p className="text-white-50 small mb-0">{copy.dashboard_historySubtitle || "Cek status OTP dan semua transaksi nomormu di sini."}</p>
          </div>
        </div>
      </header>

      <main>
        <div className="container px-4">
          <div className="kv-info-notice mb-4">
            <div className="d-flex align-items-center gap-3">
              <div className="kv-info-icon-circle">
                <i className="bi bi-info-circle-fill" />
              </div>
              <div>
                <h6 className="mb-1 fw-bold text-white">Informasi Refund Otomatis</h6>
                <p className="mb-0 text-white-50 small">
                  Setiap order yang <strong>dibatalkan</strong> atau <strong>gagal/expired</strong>, saldo akan otomatis dikembalikan ke akun Anda secara real-time.
                </p>
              </div>
            </div>
          </div>
        </div>

        {otpNotice ? (
          <div className="kv-live-notice" role="status" aria-live="polite">
            <div className="kv-live-notice-card">
              <div className="kv-live-notice-head">
                <div className="kv-live-notice-badge">
                  <span className="kv-live-notice-pulse" aria-hidden="true" />
                  <span>{copy.dashboard_otpNoticeLabel || "SMS baru masuk"}</span>
                </div>
                <button
                  type="button"
                  className="kv-live-notice-close"
                  onClick={dismissOtpNotice}
                  aria-label={copy.dashboard_noticeLater || "Nanti saja"}
                >
                  <i className="bi bi-x-lg" />
                </button>
              </div>

              <div className="kv-live-notice-copy">
                <strong>{copy.dashboard_otpNoticeTitle || "OTP sudah masuk dan siap dipakai."}</strong>
                <small>
                  {otpNotice.serviceName || copy.dashboard_serviceLabel || "Aplikasi"} - {otpNotice.country || "-"} - #{otpNotice.orderId}
                </small>
                <p>{copy.dashboard_otpNoticeBody || "Kalau nomor ini lancar dipakai, bantu kasih rating biar kualitas provider makin gampang dipantau."}</p>
              </div>

              <div className="kv-live-notice-code">
                {otpNotice.otpCode ? (
                  <span>{otpNotice.otpCode}</span>
                ) : (
                  <small>{otpNotice.sms || copy.dashboard_otpFallback || "Kode OTP berhasil diterima."}</small>
                )}
              </div>

              <div className="kv-live-notice-actions">
                {!otpNotice.rating ? (
                  <button
                    type="button"
                    className="kv-btn kv-btn-light kv-btn-sm"
                    onClick={() => openRatingPrompt(otpNotice)}
                  >
                    <i className="bi bi-star-fill" /> {copy.dashboard_rateNow || "Rating sekarang"}
                  </button>
                ) : null}
                {["received", "completed"].includes(String(otpNotice.status || "").toLowerCase()) && (
                  <button
                    type="button"
                    className="kv-btn kv-btn-outline-white kv-btn-sm"
                    onClick={() => handleCopyNoticeValue(otpNotice)}
                  >
                    <i className="bi bi-copy" />{" "}
                    {copiedNoticeOrderId === String(otpNotice.orderId || "")
                      ? (copy.dashboard_copied || "Tersalin")
                      : getOtpNoticeCopyLabel(otpNotice, copy)}
                  </button>
                )}
                <button
                  type="button"
                  className="kv-btn kv-btn-outline-white kv-btn-sm"
                  onClick={dismissOtpNotice}
                >
                  <i className="bi bi-bell-slash" /> {copy.dashboard_noticeLater || "Nanti saja"}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {activePurchase && (
          <section className="kv-section slide-in-up">
            <div className="kv-section-title">
              <i className="bi bi-broadcast text-primary" />
              <span>{(copy.dashboard_latestOtp || "Status OTP Terakhir").toUpperCase()}</span>
            </div>

          <div className="kv-card kv-card-padded border-0 shadow-lg">
            <div className="kv-otp-head d-flex justify-content-between align-items-start mb-3">
              <div className="min-w-0">
                <h2 className="h5 fw-bold mb-1 text-dark">{activePurchase.country}</h2>
                <div className="d-flex align-items-center gap-1 text-muted small">
                  <span>#{activePurchase.orderId}</span>
                  <button 
                    type="button" 
                    className={`kv-copy-btn border-0 bg-light text-muted ${copiedText === `oid-${activePurchase.orderId}` ? "copied" : ""}`}
                    style={{ width: "18px", height: "18px", fontSize: "0.6rem" }}
                    onClick={() => handleCopyToClipboard(activePurchase.orderId, `oid-${activePurchase.orderId}`)}
                  >
                    <i className={`bi ${copiedText === `oid-${activePurchase.orderId}` ? "bi-check" : "bi-copy"}`} />
                  </button>
                  <span className="mx-1">•</span>
                  <span className="text-truncate">{humanizeProvider(activePurchase.provider, anyOperatorLabel)}</span>
                </div>
              </div>
              <span className={`${statusClass(activePurchase.status)} shadow-sm d-flex align-items-center gap-1`}>
                {["waiting", "pending", "active"].includes(activePurchaseStatus) && <span className="kv-live-notice-pulse" style={{ width: "6px", height: "6px", position: "static", transform: "none" }} />}
                {statusLabel(activePurchase.status, copy)}
              </span>
            </div>

            {activePurchaseDelivered ? (
              <div className="kv-otp-box shadow-sm border-0 mb-3" style={{ background: "linear-gradient(135deg, rgba(var(--accent-rgb), 0.05) 0%, rgba(var(--accent-rgb), 0.1) 100%)" }}>
                <div className="d-flex align-items-center justify-content-between mb-3">
                  <div className="kv-otp-code display-5 fw-extrabold text-primary font-monospace" style={{ letterSpacing: "2px" }}>{activePurchase.otpCode || "---"}</div>
                  {activePurchase.otpCode && (
                    <button 
                      type="button" 
                      className={`kv-copy-btn p-2 shadow-sm ${copiedText === `otp-${activePurchase.orderId}` ? "copied" : ""}`}
                      style={{ width: "42px", height: "42px", borderRadius: "12px" }}
                      onClick={() => handleCopyToClipboard(activePurchase.otpCode, `otp-${activePurchase.orderId}`)}
                    >
                      <i className={`bi ${copiedText === `otp-${activePurchase.orderId}` ? "bi-check-lg" : "bi-copy"} fs-5`} />
                    </button>
                  )}
                </div>
                <div className="p-3 rounded-4 bg-white bg-opacity-60 border border-white shadow-sm">
                  <p className="m-0 text-dark fw-medium small line-height-base">{activePurchase.sms || copy.dashboard_otpFallback || "Kode OTP berhasil diterima."}</p>
                </div>
                 {activePurchase.sms && !["waiting", "pending", "active"].includes(String(activePurchase.status || "").toLowerCase()) && (
                  <button 
                    type="button" 
                    className="kv-btn kv-btn-light kv-btn-sm mt-3 w-100 shadow-sm border-0 fw-bold"
                    onClick={() => handleCopyToClipboard(activePurchase.sms, `sms-${activePurchase.orderId}`)}
                  >
                    <i className={`bi ${copiedText === `sms-${activePurchase.orderId}` ? "bi-check-lg" : "bi-copy"}`} /> {copiedText === `sms-${activePurchase.orderId}` ? (copy.dashboard_copied || "Tersalin") : (copy.dashboard_copyText || "Salin Semua SMS")}
                  </button>
                )}
              </div>
            ) : activePurchaseCancelled ? (
              <div className="kv-poll-bar rounded-4 border-0 mb-3" style={{ backgroundColor: "rgba(220, 53, 69, 0.08)", color: "#dc3545" }}>
                <i className="bi bi-x-circle-fill fs-5" />
                <span className="fw-bold small">{copy.dashboard_orderCancelledMsg || "Order sudah dibatalkan. Saldo telah dikembalikan."}</span>
              </div>
            ) : (
              <div className="kv-poll-bar rounded-4 shadow-sm border-0 mb-3 bg-white">
                <div className="spinner-border spinner-border-sm text-primary me-3" role="status">
                  <span className="visually-hidden">Loading...</span>
                </div>
                <div className="d-flex flex-column min-w-0">
                  <span className="fw-bold text-dark small">{copy.dashboard_waitingBarDetail || "Menunggu OTP..."}</span>
                  <span className="small text-muted opacity-75 text-truncate" style={{ fontSize: "0.65rem" }}>Sistem cek otomatis tiap 5 detik.</span>
                </div>
              </div>
            )}

            {canPromptActivePurchaseRating ? (
              <div className="kv-rating-nudge border-0 shadow-sm mb-3" style={{ background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)" }}>
                <div className="kv-rating-nudge-copy">
                  <div className="kv-rating-nudge-stars mb-1" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <i key={star} className="bi bi-star-fill text-warning" style={{ fontSize: "0.75rem" }} />
                    ))}
                  </div>
                  <strong className="text-warning-emphasis">{copy.dashboard_ratingNudgeTitle || "Mau kasih rating?"}</strong>
                </div>
                <button
                  type="button"
                  className="kv-btn kv-btn-primary kv-btn-sm border-0 shadow-sm"
                  onClick={() => openRatingPrompt(activePurchase)}
                >
                  <i className="bi bi-star-fill" /> {copy.dashboard_giveRating || "Beri Rating"}
                </button>
              </div>
            ) : null}

            <div className="kv-order-flow border-0 bg-light p-2 rounded-4 mb-3">
              <div className="kv-order-flow-line border-0 shadow-sm">
                <span className="text-muted">{copy.dashboard_number || "Nomor"}</span>
                <div className="d-flex align-items-center gap-2">
                  <strong className="text-dark">{activePurchase.number || "-"}</strong>
                  {activePurchase.number && (
                    <button 
                      type="button" 
                      className={`kv-copy-btn border-0 bg-white ${copiedText === `num-${activePurchase.orderId}` ? "copied" : ""}`}
                      onClick={() => handleCopyToClipboard(activePurchase.number, `num-${activePurchase.orderId}`)}
                    >
                      <i className={`bi ${copiedText === `num-${activePurchase.orderId}` ? "bi-check" : "bi-copy"}`} />
                    </button>
                  )}
                </div>
              </div>
              {activePurchase.telegramIdMasked && (
                <div className="kv-order-flow-line border-0 shadow-sm">
                  <span className="text-muted">ID Telegram</span>
                  <strong className="text-dark font-monospace text-truncate">
                    {activePurchase.telegramIdMasked}
                  </strong>
                </div>
              )}
              {activePurchase.twoFactorPassword && (
                <div className="kv-order-flow-line border-0 shadow-sm">
                  <span className="text-muted">Pass 2FA</span>
                  <div className="d-flex align-items-center gap-1">
                    {showPasswordMap[activePurchase.orderId] ? (
                      <strong className="text-primary font-monospace small">{activePurchase.twoFactorPassword}</strong>
                    ) : (
                      <button 
                        type="button" 
                        className="btn btn-sm btn-link p-0 text-decoration-none fw-bold small"
                        onClick={() => setShowPasswordMap(prev => ({ ...prev, [activePurchase.orderId]: true }))}
                      >
                        Buka
                      </button>
                    )}
                    {showPasswordMap[activePurchase.orderId] && (
                      <button 
                        type="button" 
                        className={`kv-copy-btn border-0 bg-white ${copiedText === `pass-${activePurchase.orderId}` ? "copied" : ""}`}
                        onClick={() => handleCopyToClipboard(activePurchase.twoFactorPassword, `pass-${activePurchase.orderId}`)}
                        style={{ width: "20px", height: "20px", fontSize: "0.65rem" }}
                      >
                        <i className={`bi ${copiedText === `pass-${activePurchase.orderId}` ? "bi-check" : "bi-copy"}`} />
                      </button>
                    )}
                  </div>
                </div>
              )}
              <div className="kv-order-flow-line border-0 shadow-sm">
                <span className="text-muted">{copy.dashboard_created || "Dibuat"}</span>
                <strong className="text-dark text-truncate">{formatDate(activePurchase.createdAt, locale)}</strong>
              </div>
              <div className="kv-order-flow-line border-0 shadow-sm">
                <span className="text-muted">{copy.dashboard_etaLabel || "Estimasi"}</span>
                <strong className="text-dark text-truncate">
                  {activePurchaseDelivered
                    ? (copy.dashboard_otpReceived || "OTP masuk")
                    : activePurchaseCancelled
                      ? (copy.dashboard_cancelled || "Dibatalkan")
                      : activePurchaseStatus === "failed"
                        ? (copy.dashboard_failed || "Gagal")
                        : (copy.dashboard_etaWindow || "1-5 menit")}
                </strong>
              </div>
              <div className="kv-order-flow-line border-0 shadow-sm">
                <span className="text-muted">{copy.dashboard_waitTimeLabel || "Waktu"}</span>
                <strong className="text-dark text-truncate">
                  {mounted ? formatElapsedTime(activePurchase.createdAt, locale, ["waiting", "pending", "active"].includes(activePurchaseStatus) ? null : (activePurchase.updatedAt || activePurchase.createdAt)) : "-"}
                </strong>
              </div>
            </div>

            {activePurchaseChecklist.length > 0 ? (
              <div className="kv-order-checklist mb-3">
                {activePurchaseChecklist.map((item, index) => (
                  <div key={`${activePurchase.orderId}-${index}`} className={`kv-order-checklist-item border-0 shadow-sm ${item.tone}`.trim()}>
                    <span className="kv-order-checklist-icon border-0 bg-white shadow-xs">
                      <i className={`bi ${item.icon}`} />
                    </span>
                    <div className="kv-order-checklist-copy">
                      <strong className="small">{item.title}</strong>
                      <small className="opacity-75" style={{ fontSize: "0.65rem" }}>{item.detail}</small>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="kv-topup-action-stack gap-2">
              <Link href="/dashboard" className="kv-btn kv-btn-primary kv-btn-full border-0 shadow-sm" scroll={false}>
                <i className="bi bi-grid-fill" /> {copy.profile_openDashboard || "Home"}
              </Link>
              <Link href="/topup" className="kv-btn kv-btn-light kv-btn-full border-0 shadow-sm" scroll={false}>
                <i className="bi bi-wallet2" /> {copy.profile_openTopup || "Topup"}
              </Link>
              <Link href="/profile" className="kv-btn kv-btn-light kv-btn-full border-0 shadow-sm" scroll={false}>
                <i className="bi bi-person-fill" /> {copy.nav_profile || "Profil"}
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="kv-section kv-section-last fade-in">
        <div className="kv-section-title">
          <i className="bi bi-clock-history text-muted" />
          <span>{(copy.dashboard_historyTitle || "Riwayat Order").toUpperCase()}</span>
        </div>

        <div className="kv-card kv-card-padded border-0 shadow-sm">
          {normalizedPurchases.length === 0 ? (
            <div className="kv-empty-state py-5 text-center">
              <i className="bi bi-inbox fs-1 opacity-20 d-block mb-2" />
              {copy.dashboard_noHistory || "Belum ada order nomor."}
            </div>
          ) : (
            <div className="kv-history-list">
              {normalizedPurchases.map((item) => {
                const itemStatus = String(item.status || "").toLowerCase();
                const canRateItem = (itemStatus === "completed" || itemStatus === "received") && !item.rating;
                const isActive = activePurchase && String(activePurchase.orderId) === String(item.orderId);
                if (isActive) return null;

                return (
                <article key={item.orderId || item.id} className="kv-history-item kv-history-item-wide border-bottom py-3">
                  <div className="kv-history-icon shadow-sm bg-light text-primary border-0">
                    <i className="bi bi-phone-fill" />
                  </div>
                  
                  <div className="kv-history-copy min-w-0">
                    <strong className="text-dark text-truncate d-block">
                      {item.country} - {humanizeProvider(item.provider, anyOperatorLabel)}
                    </strong>
                    <div className="d-flex align-items-center gap-2">
                      <span className="text-muted small">#{item.orderId}</span>
                      <button 
                        type="button" 
                        className={`kv-copy-btn border-0 bg-transparent text-muted opacity-50 ${copiedText === `oid-${item.orderId}` ? "copied" : ""}`}
                        style={{ width: "16px", height: "16px", fontSize: "0.6rem" }}
                        onClick={() => handleCopyToClipboard(item.orderId, `oid-${item.orderId}`)}
                      >
                        <i className={`bi ${copiedText === `oid-${item.orderId}` ? "bi-check" : "bi-copy"}`} />
                      </button>
                    </div>
                    <small className="text-muted-50" suppressHydrationWarning style={{ fontSize: "0.65rem" }}>
                      {mounted ? formatDate(item.updatedAt || item.createdAt, locale) : "..."}
                    </small>
                  </div>
                  
                  <div className="kv-history-side d-flex flex-column align-items-end gap-1">
                    <span className={`${statusClass(item.status)} py-1 px-2`} style={{ fontSize: "0.6rem" }}>{statusLabel(item.status, copy)}</span>
                    <div className="d-flex align-items-center gap-1 mt-1">
                      <div className="font-monospace fw-bold text-dark" style={{ fontSize: "0.75rem" }}>{item.number || "-"}</div>
                      {item.number && (
                        <button 
                          type="button" 
                          className={`kv-copy-btn border-0 bg-transparent text-muted ${copiedText === `hist-num-${item.orderId}` ? "copied" : ""}`}
                          style={{ width: "20px", height: "20px", fontSize: "0.65rem" }}
                          onClick={() => handleCopyToClipboard(item.number, `hist-num-${item.orderId}`)}
                        >
                          <i className={`bi ${copiedText === `hist-num-${item.orderId}` ? "bi-check" : "bi-copy"}`} />
                        </button>
                      )}
                    </div>

                    {item.otpCode && (
                      <div className="d-flex align-items-center gap-2 bg-success bg-opacity-10 p-1 px-2 rounded-3 border border-success border-opacity-10 mt-1">
                        <div className="text-success fw-extrabold font-monospace" style={{ fontSize: "0.85rem", letterSpacing: "1px" }}>{item.otpCode}</div>
                        <button 
                          type="button" 
                          className={`kv-copy-btn border-0 bg-transparent text-success ${copiedText === `hist-otp-${item.orderId}` ? "copied" : ""}`}
                          style={{ width: "20px", height: "20px" }}
                          onClick={() => handleCopyToClipboard(item.otpCode, `hist-otp-${item.orderId}`)}
                        >
                          <i className={`bi ${copiedText === `hist-otp-${item.orderId}` ? "bi-check" : "bi-copy"}`} />
                        </button>
                      </div>
                    )}

                    {canRateItem && (
                       <button 
                         type="button" 
                         className="kv-history-rate-btn kv-btn kv-btn-light kv-btn-sm py-1 px-2 border-0 shadow-xs mt-1"
                         style={{ fontSize: "0.65rem", minHeight: "26px" }}
                         onClick={() => openRatingPrompt(item)}
                       >
                         <i className="bi bi-star-fill text-warning me-1" /> {copy.dashboard_giveRating || "Rate"}
                       </button>
                    )}
                  </div>

                  {item.sms && (
                    <div className="grid-col-all mt-2 p-2 rounded-3 bg-light border-0 shadow-none d-flex justify-content-between align-items-center gap-3 overflow-hidden" style={{ gridColumn: "1 / -1" }}>
                      <small className="text-muted fw-normal text-truncate" style={{ fontSize: "0.7rem" }}>{item.sms}</small>
                      {!["waiting", "pending", "active"].includes(String(item.status || "").toLowerCase()) && (
                        <button 
                          type="button" 
                          className={`kv-copy-btn shadow-xs bg-white border-0 ${copiedText === `hist-sms-${item.orderId}` ? "copied" : ""}`}
                          style={{ width: "26px", height: "26px", flexShrink: 0 }}
                          onClick={() => handleCopyToClipboard(item.sms, `hist-sms-${item.orderId}`)}
                        >
                          <i className={`bi ${copiedText === `hist-sms-${item.orderId}` ? "bi-check" : "bi-copy"} fs-6`} />
                        </button>
                      )}
                    </div>
                  )}
                </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {ratingOrder && (
        <div className="kv-modal-backdrop">
          <div className="kv-modal-card">
            <div className="kv-modal-header">
              <strong>{copy.dashboard_ratingModalTitle || "Beri Rating Order #"} {ratingOrder.orderId}</strong>
              <button type="button" className="kv-modal-close" onClick={() => setRatingOrder(null)}>
                <i className="bi bi-x-lg" />
              </button>
            </div>
            <form className="kv-modal-body" onSubmit={submitRating}>
              <p className="mb-2 text-muted">
                {copy.dashboard_ratingModalSubtitle?.replace("{country}", ratingOrder.country) || `Bagaimana kualitas nomor di ${ratingOrder.country}?`}
              </p>

              <div className="kv-star-picker d-flex gap-2 justify-content-center mb-3">
                {[1, 2, 3, 4, 5].map(star => (
                   <button 
                     key={star} 
                     type="button" 
                     className={`kv-star-btn ${ratingValue >= star ? "active" : ""}`}
                     onClick={() => setRatingValue(star)}
                   >
                     <i className={`bi ${ratingValue >= star ? "bi-star-fill" : "bi-star"}`} />
                   </button>
                ))}
              </div>
              <textarea 
                className="form-control mb-3" 
                placeholder={copy.dashboard_ratingCommentPlaceholder || "Ada masukan tambahan? (Opsional)"}
                rows="3"
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
              />
              <button type="submit" className="kv-btn kv-btn-primary kv-btn-full" disabled={ratingSubmitting}>
                {ratingSubmitting ? (copy.dashboard_sendingRating || "Mengirim...") : (copy.dashboard_sendRatingBtn || "Kirim Rating Bintang ") + ratingValue}
              </button>

            </form>
          </div>
        </div>
      )}
      </main>

      <AppBottomNav active="/orders" user={user} />
    </div >
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <OrdersPageSkeleton showBottomNav />
      }
    >
      <OrdersPageContent />
    </Suspense>
  );
}
