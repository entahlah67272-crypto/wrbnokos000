"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AppBottomNav from "@/components/AppBottomNav";
import StatusPage from "@/components/StatusPage";
import useSiteSettings from "@/hooks/useSiteSettings";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { getTopupMethod, getTopupMethods } from "@/lib/topup-methods";
import { getLocale, getUiCopy } from "@/lib/ui-copy";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";

function formatCurrency(value, locale = "id-ID") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(value || 0);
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

function statusLabel(status, copy) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "completed") {
    return copy.topup_success || "Success";
  }
  if (normalized === "expired") {
    return copy.topup_expired || "Expired";
  }
  if (normalized === "canceled" || normalized === "cancelled") {
    return copy.topup_cancelInvoice || "Cancelled";
  }
  if (normalized === "failed") {
    return copy.dashboard_failed || "Failed";
  }
  return copy.topup_pending || "Pending";
}

function statusClass(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "completed") {
    return "kv-badge kv-badge-success";
  }
  if (normalized === "expired" || normalized === "failed" || normalized === "canceled" || normalized === "cancelled") {
    return "kv-badge kv-badge-danger";
  }
  return "kv-badge kv-badge-warning";
}

export default function TopUpPage() {
  const router = useRouter();
  const siteSettings = useSiteSettings();
  const maintenanceStatus = useMaintenanceStatus();
  const copy = getUiCopy(siteSettings.language);
  const locale = getLocale(siteSettings.language);

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [checkingId, setCheckingId] = useState("");
  const [cancelingId, setCancelingId] = useState("");
  const [user, setUser] = useState(null);
  const [topups, setTopups] = useState([]);
  const [method, setMethod] = useState("qris");
  const [amount, setAmount] = useState("5000");
  const [timeLeft, setTimeLeft] = useState("");
  const expiredAlertShownRef = useRef(new Set());
  const activeTopup = topups.find((item) => item && String(item.status || "").toLowerCase() === "pending") || null;
  const latestTopup = topups[0] || null;
  const latestExpiredTopup = latestTopup && String(latestTopup.status || "").toLowerCase() === "expired" ? latestTopup : null;


  const topupMethods = useMemo(() => {
    const methods = getTopupMethods(siteSettings.language, siteSettings);
    return Array.isArray(methods) ? methods.filter((item) => item && typeof item === "object") : [];
  }, [siteSettings]);
  const activeMethod = useMemo(
    () => getTopupMethod(activeTopup?.paymentMethod, siteSettings.language, siteSettings),
    [activeTopup?.paymentMethod, siteSettings]
  );
  const activeInstructions = Array.isArray(activeMethod?.instructions) ? activeMethod.instructions : [];

  const loadData = useCallback(async () => {
    setLoading(true);

    try {
      const [meResponse, topupResponse] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/topup", { cache: "no-store" })
      ]);

      if (meResponse.status === 401 || topupResponse.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      const meData = (await parseJsonResponse(meResponse)) || {};
      if (!meResponse.ok) {
        await showErrorAlert("Gagal memuat data", meData.message || "Gagal memuat data user.");
        return;
      }

      const topupData = (await parseJsonResponse(topupResponse)) || {};
      if (!topupResponse.ok) {
        await showErrorAlert("Gagal memuat riwayat", formatApiErrorMessage(topupData, "Gagal memuat riwayat top up."));
        return;
      }

      const userData = meData.user || null;
      setUser(userData);
      const normalizedTopups = Array.isArray(topupData.topups)
        ? topupData.topups.filter((item) => item && typeof item === "object")
        : [];
      setTopups(normalizedTopups);

      // Check if user is suspended
      if (userData && String(userData.status || "").toLowerCase() === "suspended") {
        await showErrorAlert(
          "Akun Disuspend",
          `${userData.suspensionReason || "Akun Anda telah disuspend."}\n\nAnda tidak bisa menambah saldo saat ini. Hubungi dukungan pelanggan untuk informasi lebih lanjut.`
        );
        // Redirect to dashboard
        setTimeout(() => router.replace("/dashboard", { scroll: false }), 2000);
      }
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat memuat data top up.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (!topupMethods.some((item) => item.id === method)) {
      setMethod(topupMethods[0]?.id || "qris");
    }
  }, [topupMethods, method]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      const raw = window.sessionStorage.getItem("topup:expired-alert-shown");
      if (raw) {
        expiredAlertShownRef.current = new Set(JSON.parse(raw));
      }
    } catch {
      expiredAlertShownRef.current = new Set();
    }
  }, []);

  const showExpiredTopupAlert = useCallback(async (topup) => {
    const alertKey = String(topup?.id || topup?.orderId || "").trim();
    if (!alertKey || expiredAlertShownRef.current.has(alertKey)) {
      return;
    }

    expiredAlertShownRef.current.add(alertKey);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(
          "topup:expired-alert-shown",
          JSON.stringify(Array.from(expiredAlertShownRef.current))
        );
      } catch {
      }
    }

    await showErrorAlert(
      copy.topup_expiredNow || "Invoice sudah kedaluwarsa",
      copy.topup_expiredAlertText || "Silakan buat invoice baru jika ingin melanjutkan deposit.",
      { confirmButtonText: "Oke" }
    );
  }, [copy.topup_expiredAlertText, copy.topup_expiredNow]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!latestExpiredTopup) {
      return;
    }

    showExpiredTopupAlert(latestExpiredTopup);
  }, [latestExpiredTopup, showExpiredTopupAlert]);

  // Countdown timer effect
  useEffect(() => {
    if (!activeTopup?.expiredAt || activeTopup.status !== "pending") {
      setTimeLeft("");
      return;
    }

    const timer = setInterval(() => {
      const now = new Date().getTime();
      const expiry = new Date(activeTopup.expiredAt).getTime();
      const diff = expiry - now;

      if (diff <= 0) {
        setTimeLeft("");
        clearInterval(timer);
        showExpiredTopupAlert(activeTopup);
        // Reload data if just expired to update status
        loadData();
      } else {
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeLeft(`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [activeTopup, activeTopup?.expiredAt, activeTopup?.status, loadData, showExpiredTopupAlert]);


  async function createTopup(event) {
    event.preventDefault();

    const selectedMethod = getTopupMethod(method, siteSettings.language);
    const confirm = await showConfirmAlert({
      title: "Buat Invoice Deposit?",
      text: `Metode: ${selectedMethod?.label || method} | Nominal: ${formatCurrency(Number(amount) || 0, locale)}`,
      confirmButtonText: "Ya, Buat Invoice",
      cancelButtonText: "Batal"
    });
    if (!confirm?.isConfirmed) {
      return;
    }

    setCreating(true);

    try {
      const response = await fetch("/api/topup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          method,
          amount: Number(amount)
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }

        await showErrorAlert("Invoice gagal dibuat", formatApiErrorMessage(data, "Gagal membuat invoice top up."));
        return;
      }

      await loadData();
      await showSuccessAlert("Invoice berhasil dibuat", "Silakan lanjutkan pembayaran.");
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat membuat invoice.");
    } finally {
      setCreating(false);
    }
  }

  async function checkStatus(topupId) {
    const confirm = await showConfirmAlert({
      title: "Cek Status Pembayaran?",
      text: "Sistem akan mengecek status pembayaran terbaru dari gateway.",
      confirmButtonText: "Ya, Cek",
      cancelButtonText: "Batal"
    });
    if (!confirm?.isConfirmed) {
      return;
    }

    setCheckingId(topupId);

    try {
      const response = await fetch("/api/topup/check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          topupId
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }

        await showErrorAlert("Cek status gagal", formatApiErrorMessage(data, "Gagal mengecek status pembayaran."));
        return;
      }

      await loadData();
      window.dispatchEvent(new Event("auth-changed"));
      router.refresh();
      await showSuccessAlert("Status diperbarui", data.message || "Status pembayaran diperbarui.");
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat cek status pembayaran.");
    } finally {
      setCheckingId("");
    }
  }

  async function cancelTopup(topupId) {
    const confirm = await showConfirmAlert({
      title: "Batalkan Invoice?",
      text: "Invoice pending akan dibatalkan dan tidak bisa dibayar lagi.",
      confirmButtonText: "Ya, Batalkan",
      cancelButtonText: "Kembali"
    });
    if (!confirm?.isConfirmed) {
      return;
    }

    setCancelingId(topupId);

    try {
      const response = await fetch("/api/topup/cancel", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          topupId
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        if (response.status === 401) {
          router.replace("/401", { scroll: false });
          return;
        }

        await showErrorAlert("Cancel invoice gagal", formatApiErrorMessage(data, "Gagal membatalkan invoice."));
        return;
      }

      await loadData();
      window.dispatchEvent(new Event("auth-changed"));
      router.refresh();
      await showSuccessAlert("Invoice dibatalkan", data.message || "Invoice berhasil dibatalkan.");
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Terjadi kesalahan saat membatalkan invoice.");
    } finally {
      setCancelingId("");
    }
  }

  const qrisImageUrl =
    activeTopup?.paymentMethod === "qris" && activeTopup?.paymentNumber
      ? `/api/qr?size=400&text=${encodeURIComponent(activeTopup.paymentNumber)}`
      : "";

  async function downloadQR() {
    if (!qrisImageUrl) return;
    try {
      const response = await fetch(qrisImageUrl);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `QRIS-${activeTopup?.orderId || "payment"}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      await showErrorAlert("Gagal unduh QR", "Terjadi kesalahan saat mengunduh gambar QR.");
    }
  }

  const presetAmounts = ["5000", "10000", "25000", "50000", "100000", "250000"];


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
    <div className="kv-deposit-app kv-topup-page kv-has-bottom-nav">
      <header className="kv-dep-header">
        <div className="kv-dep-header-row">
          <Link href="/dashboard" className="kv-back-link" aria-label="Kembali ke dashboard" scroll={false}>
            <i className="bi bi-arrow-left" />
          </Link>
          <div>
            <h1>{copy.topup_title || "Deposit Saldo"}</h1>
            <p>{copy.topup_subtitle || "Buat invoice, bayar sesuai instruksi, lalu cek status otomatis dari halaman ini."}</p>
          </div>
        </div>
      </header>

      <main>
        <div className="kv-balance-float">
          <div>
            <div className="kv-balance-lbl">
              <i className="bi bi-wallet2" /> {copy.topup_yourBalance || "Saldo Anda"}
            </div>
            <div className="kv-balance-val">{formatCurrency(user?.balance, locale)}</div>
          </div>
          <span className="kv-balance-count">
            {topups.length} {copy.topup_invoice || "invoice"}
          </span>
        </div>

        <div className="kv-dep-content">
          <div className="kv-card kv-card-padded kv-dep-block">
            <div className="kv-section-title kv-section-title-compact">
              <i className="bi bi-cash-coin" />
            <span>{(copy.topup_newInvoice || "Buat Invoice Baru").toUpperCase()}</span>
          </div>

          <div className="kv-amounts">
            {presetAmounts.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`kv-amt-btn ${amount === preset ? "selected" : ""}`}
                onClick={() => setAmount(preset)}
              >
                {formatCurrency(Number(preset), locale)}
              </button>
            ))}
          </div>

          <form onSubmit={createTopup}>
            <div className="kv-form-group">
              <label className="kv-label" htmlFor="amount">
                {copy.topup_amountLabel || "Nominal Isi Saldo"}
              </label>
              <input
                id="amount"
                type="number"
                min="5000"
                step="1000"
                className="kv-input"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
            </div>

            <div className="kv-payment-methods">
              {topupMethods.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`kv-payment-btn ${method === item.id ? "selected" : ""}`}
                  onClick={() => setMethod(item.id)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.icon} alt={item.label} />
                  <div className="kv-payment-name">{item.label}</div>
                  <div className="kv-payment-fee">
                    {item.fee > 0 ? (
                      <span className="text-success fw-bold">+{formatCurrency(item.fee, locale)}</span>
                    ) : (
                      "Tanpa Biaya Admin"
                    )}
                  </div>
                </button>
              ))}
            </div>

            <button className="kv-btn kv-btn-primary kv-btn-full" type="submit" disabled={creating}>
              {creating ? copy.topup_creatingInvoice || "Creating Invoice..." : copy.topup_createInvoice || "Create Invoice"}
            </button>
          </form>
        </div>

        <div className="kv-card kv-card-padded kv-dep-block">
          <div className="kv-section-title kv-section-title-compact">
            <i className="bi bi-book-half" />
            <span>{copy.topup_tutorialTitle || "Butuh panduan pembayaran?"}</span>
          </div>
          <p className="text-muted small mb-3">{copy.topup_tutorialSubtitle || "Baca tutorial cara deposit dan cek status pembayaran langsung dari pusat tutorial."}</p>
          <Link href="/tutorials" className="kv-btn kv-btn-outline kv-btn-full" scroll={false}>
            <i className="bi bi-box-arrow-up-right" />
            {copy.topup_openTutorials || "View Tutorials"}
          </Link>
        </div>

        {activeTopup && (
          <div className="kv-card kv-card-padded kv-dep-block">
            <div className="kv-section-title kv-section-title-compact">
              <i className="bi bi-credit-card-2-front-fill" />
              <span>{(copy.topup_activeInstruction || "Instruksi Pembayaran Aktif").toUpperCase()}</span>
            </div>

            <div className="kv-topup-summary">
              <div>
                <div className="kv-summary-label">{copy.topup_orderId || "Order ID"}</div>
                <div className="kv-summary-value">{activeTopup.orderId}</div>
              </div>
              <div>
                <div className="kv-summary-label">{copy.topup_method || "Metode"}</div>
                <div className="kv-summary-value">{activeMethod?.label || activeTopup.paymentMethod}</div>
              </div>
            </div>

            <div className="kv-payment-info">
              <div className="kv-payment-meta">
                <p>
                  <strong>{copy.topup_amount || "Nominal Top Up"}:</strong> {formatCurrency(activeTopup.amount, locale)}
                </p>
                <p>
                  <strong>{copy.topup_total || "Total Bayar"}:</strong> {formatCurrency(activeTopup.totalPayment, locale)}
                </p>
                <p>
                  <strong>{copy.topup_status || "Status"}:</strong>{" "}
                  <span className={statusClass(activeTopup.status)}>{statusLabel(activeTopup.status, copy)}</span>
                </p>
                <p>
                  <strong>{copy.topup_expire || "Berlaku Sampai"}:</strong> {formatDate(activeTopup.expiredAt, locale)}
                </p>
              </div>

              {activeTopup.paymentMethod === "qris" ? (
                  <div className="kv-qr-card">
                    <div className="kv-qr-title">{copy.topup_qrTitle || "Scan QR Code untuk membayar"}</div>
                    
                    {timeLeft && (
                      <div className="kv-expiry-timer text-primary">
                        {`${copy.topup_expiresIn || "Berakhir dalam"}: ${timeLeft}`}
                      </div>
                    )}

                    {qrisImageUrl && (
                      <div className="kv-qr-wrapper">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qrisImageUrl} alt="QRIS Code" className="kv-qr-img" />
                        
                        <button 
                          type="button" 
                          className="kv-btn kv-btn-outline kv-btn-sm mt-3"
                          onClick={downloadQR}
                        >
                          <i className="bi bi-download" /> {copy.topup_downloadQr || "Download Kode QR"}
                        </button>
                      </div>
                    )}
                    <div className="kv-qr-caption mt-3">{copy.topup_qrCaption || "Gunakan e-wallet atau mobile banking yang mendukung QRIS."}</div>
                  </div>

              ) : (
                  <div className="kv-va-box">
                    <div className="w-100">
                      <div className="kv-summary-label">{copy.topup_vaNumber || "Nomor Virtual Account"}</div>
                      <div className="kv-va-num">{activeTopup.paymentNumber || "-"}</div>
                      
                      {timeLeft && (
                        <div className="text-center mt-3 small fw-bold text-primary">
                          <i className="bi bi-clock-history me-1" />
                          {`${copy.topup_expiresIn || "Berakhir dalam"}: ${timeLeft}`}
                        </div>
                      )}
                    </div>
                  </div>
              )}
            </div>

              {/* Payment Instructions */}
              {activeInstructions.length > 0 && (
                <div className="kv-payment-instructions">
                  <div className="kv-payment-instructions-title">
                    <i className="bi bi-info-circle-fill text-primary"></i>
                    {copy.topup_howToPay || "Cara Pembayaran"}
                  </div>
                  <div className="kv-payment-instructions-list">
                    {activeInstructions.map((step, idx) => (
                      <div key={idx} className="kv-payment-instruction">
                        <span className="kv-payment-instruction-step">
                          {idx + 1}
                        </span>
                        <p>{step}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            <div className="kv-poll-bar">
              <i className="bi bi-hourglass-split" />
              <span>{copy.topup_pendingBar || "This invoice is still active. Click check status after completing the payment."}</span>
            </div>

            <div className="kv-topup-action-stack">
              <button
                type="button"
                className="kv-btn kv-btn-primary kv-btn-full"
                disabled={checkingId === activeTopup.id || cancelingId === activeTopup.id}
                onClick={() => checkStatus(activeTopup.id)}
              >
                {checkingId === activeTopup.id ? copy.topup_checkingStatus || "Checking Status..." : copy.topup_paidCheck || "I've Paid, Check Status"}
              </button>
              <button
                type="button"
                className="kv-btn kv-btn-danger kv-btn-full"
                disabled={cancelingId === activeTopup.id || checkingId === activeTopup.id}
                onClick={() => cancelTopup(activeTopup.id)}
              >
                {cancelingId === activeTopup.id ? copy.topup_cancelingInvoice || "Canceling Invoice..." : copy.topup_cancelInvoice || "Cancel Invoice"}
              </button>
            </div>

          </div>
        )}

        <div className="kv-card kv-card-padded kv-dep-block">
          <div className="kv-section-title kv-section-title-compact">
            <i className="bi bi-clock-history" />
            <span>{(copy.topup_history || "Riwayat Top Up").toUpperCase()}</span>
          </div>

          {loading ? (
            <div className="kv-empty-state">{copy.topup_loadingHistory || "Loading top-up history..."}</div>
          ) : topups.length === 0 ? (
            <div className="kv-empty-state">{copy.topup_noHistory || "No top-up history yet."}</div>
          ) : (
            <div className="kv-history-list">
              {topups.map((item) => (
                <article key={item.id} className="kv-history-item kv-history-item-wide">
                  <div className="kv-history-icon">
                    <i className="bi bi-wallet2" />
                  </div>
                  <div className="kv-history-copy">
                    <strong>{getTopupMethod(item.paymentMethod, siteSettings.language)?.label || item.paymentMethod}</strong>
                    <span>{item.orderId}</span>
                    <small>{formatDate(item.createdAt, locale)}</small>
                  </div>
                  <div className="kv-history-side">
                    <div className="kv-history-value">{formatCurrency(item.totalPayment, locale)}</div>
                    <span className={statusClass(item.status)}>{statusLabel(item.status, copy)}</span>
                    {item.status === "pending" && (
                      <div className="kv-history-action-row">
                        <button
                          type="button"
                          className="kv-btn kv-btn-outline kv-btn-sm"
                          disabled={checkingId === item.id || cancelingId === item.id}
                          onClick={() => checkStatus(item.id)}
                        >
                          {checkingId === item.id ? "Cek..." : copy.topup_checkStatus || "Check Status"}
                        </button>
                        <button
                          type="button"
                          className="kv-btn kv-btn-danger kv-btn-sm"
                          disabled={cancelingId === item.id || checkingId === item.id}
                          onClick={() => cancelTopup(item.id)}
                        >
                          {cancelingId === item.id ? "Cancel..." : copy.topup_cancelShort || "Cancel"}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
      </main>

      <AppBottomNav active="/topup" user={user} />
    </div>
  );
}
