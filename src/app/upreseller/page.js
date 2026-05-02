"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppBottomNav from "@/components/AppBottomNav";
import StatusPage from "@/components/StatusPage";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { formatApiErrorMessage, parseJsonResponse } from "@/lib/api-error";
import { getPublicSiteUrl } from "@/lib/site-url";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "@/lib/sweetalert";
import styles from "./page.module.css";

const DEFAULT_API_BASE_URL = `${getPublicSiteUrl()}/api/reseller/v1`;

const DEFAULT_API_DOCS = {
  baseUrl: DEFAULT_API_BASE_URL,
  authHeader: {
    name: "x-api-key",
    format: "x-api-key: <YOUR_API_KEY>"
  },
  endpoints: [
    { method: "GET", path: "/api/reseller/v1/servers", description: "Daftar server nokos aktif." },
    { method: "GET", path: "/api/reseller/v1/services?serverId=1&countryId=6", description: "Daftar layanan per server." },
    { method: "GET", path: "/api/reseller/v1/countries?serverId=1&serviceId=tg", description: "Daftar negara berdasarkan layanan." },
    { method: "GET", path: "/api/reseller/v1/providers?serverId=1&countryId=6", description: "Daftar operator/provider." },
    { method: "GET", path: "/api/reseller/v1/virtual-numbers", description: "Daftar virtual number aktif." },
    { method: "GET", path: "/api/reseller/v1/balance", description: "Cek saldo reseller (IDR)." }
  ]
};

function text(value) {
  return String(value || "").trim();
}

function formatDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    return "-";
  }

  return date.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function requestStatusBadge(status) {
  const normalized = text(status).toLowerCase();
  if (normalized === "approved") {
    return <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">Disetujui</span>;
  }
  if (normalized === "rejected") {
    return <span className="badge bg-danger-subtle text-danger-emphasis border border-danger-subtle">Ditolak</span>;
  }

  return <span className="badge bg-warning text-dark border border-warning-subtle">Menunggu Review</span>;
}

function buildCurlExample(baseUrl, endpointPath, method = "GET") {
  const rawBase = text(baseUrl) || DEFAULT_API_DOCS.baseUrl;
  const rawPath = text(endpointPath);
  let cleanPath = rawPath;

  if (!rawPath.startsWith("http://") && !rawPath.startsWith("https://")) {
    if (rawPath.startsWith("/")) {
      try {
        const parsedBase = new URL(rawBase);
        cleanPath = `${parsedBase.origin}${rawPath}`;
      } catch {
        cleanPath = rawPath;
      }
    } else {
      cleanPath = `${rawBase.replace(/\/+$/, "")}/${rawPath.replace(/^\/+/, "")}`;
    }
  }

  const safeMethod = text(method).toUpperCase() || "GET";
  return `curl -X ${safeMethod} "${cleanPath}" \\
  -H "x-api-key: YOUR_API_KEY" \\
  -H "Content-Type: application/json"`;
}

export default function UpResellerPage() {
  const router = useRouter();
  const maintenanceStatus = useMaintenanceStatus();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [user, setUser] = useState(null);
  const [resellerState, setResellerState] = useState({
    role: "user",
    resellerActive: false,
    canApply: false,
    request: null
  });
  const [apiDocs, setApiDocs] = useState(null);
  const [form, setForm] = useState({
    fullName: "",
    businessName: "",
    contact: "",
    useCase: "",
    reason: "",
    monthlyOrders: ""
  });

  const loadData = useCallback(async () => {
    setLoading(true);

    try {
      const [meResponse, resellerResponse] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/reseller/request", { cache: "no-store" })
      ]);

      if (meResponse.status === 401 || resellerResponse.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      const meData = (await parseJsonResponse(meResponse)) || {};
      if (!meResponse.ok) {
        await showErrorAlert("Gagal memuat akun", formatApiErrorMessage(meData, "Tidak bisa memuat akun."));
        return;
      }

      const resellerData = (await parseJsonResponse(resellerResponse)) || {};
      if (!resellerResponse.ok) {
        await showErrorAlert(
          "Gagal memuat data reseller",
          formatApiErrorMessage(resellerData, "Tidak bisa memuat status reseller.")
        );
        return;
      }

      const currentUser = meData.user || null;
      setUser(currentUser);
      setResellerState({
        role: text(resellerData.role || currentUser?.role || "user"),
        resellerActive: Boolean(resellerData.resellerActive),
        canApply: Boolean(resellerData.canApply),
        request: resellerData.request || null
      });
      setApiDocs(resellerData.apiDocs || null);

      setForm((prev) => ({
        ...prev,
        fullName: prev.fullName || text(currentUser?.name)
      }));
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa memuat halaman upgrade reseller.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [loadData]);

  async function handleSubmit(event) {
    event.preventDefault();

    const confirmation = await showConfirmAlert({
      title: "Kirim pengajuan reseller?",
      text: "Pastikan data bisnis dan alasan penggunaan API sudah benar.",
      confirmButtonText: "Ya, Kirim",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/reseller/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ...form,
          monthlyOrders: Number(form.monthlyOrders) || 0
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        await showErrorAlert("Pengajuan gagal", formatApiErrorMessage(data, "Pengajuan reseller gagal dikirim."));
        return;
      }

      await showSuccessAlert("Pengajuan terkirim", data.message || "Pengajuan reseller berhasil dikirim.");
      await loadData();
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa mengirim pengajuan reseller.");
    } finally {
      setSubmitting(false);
    }
  }

  const requestStatus = text(resellerState.request?.status || "");
  const isPending = requestStatus === "pending";
  const isRejected = requestStatus === "rejected";
  const docs = useMemo(() => {
    if (!apiDocs || typeof apiDocs !== "object") {
      return DEFAULT_API_DOCS;
    }

    return {
      baseUrl: text(apiDocs.baseUrl) || DEFAULT_API_DOCS.baseUrl,
      authHeader: {
        name: text(apiDocs.authHeader?.name) || DEFAULT_API_DOCS.authHeader.name,
        format: text(apiDocs.authHeader?.format) || DEFAULT_API_DOCS.authHeader.format
      },
      endpoints: Array.isArray(apiDocs.endpoints) && apiDocs.endpoints.length > 0
        ? apiDocs.endpoints
        : DEFAULT_API_DOCS.endpoints
    };
  }, [apiDocs]);
  const sampleEndpoint = useMemo(() => {
    return docs.endpoints.find((item) => text(item.path).includes("/balance")) || docs.endpoints[0] || null;
  }, [docs.endpoints]);
  const curlExample = useMemo(() => {
    if (!sampleEndpoint) {
      return "";
    }

    return buildCurlExample(docs.baseUrl, sampleEndpoint.path, sampleEndpoint.method);
  }, [docs.baseUrl, sampleEndpoint]);

  if (maintenanceStatus.enabled) {
    return (
      <StatusPage
        code="503"
        title="Maintenance"
        description={maintenanceStatus.message}
        primaryHref="/"
        primaryLabel="Kembali ke Beranda"
      />
    );
  }

  if (loading) {
    return (
      <main className="container py-5">
        <div className="d-flex align-items-center justify-content-center py-5 text-muted gap-3">
          <div className="spinner-border text-success" />
          <span>Memuat halaman reseller...</span>
        </div>
      </main>
    );
  }

  return (
    <div className={`pb-5 ${styles.page}`}>
      <main className={`container py-4 ${styles.main}`}>
        <section className={styles.heroCard}>
          <div className={styles.heroTop}>
            <div className={styles.heroCopy}>
              <span className={styles.kicker}>
                <i className="bi bi-stars" />
                Program Partner
              </span>
              <h1 className={styles.title}>Upgrade reseller dengan akses API rapi</h1>
              <p className={styles.subtitle}>
                Ajukan akses reseller untuk mendapatkan API key, whitelist IP, request logs, dan endpoint nokos siap integrasi.
              </p>
              <div className={styles.chips}>
                <span className={styles.chip}><i className="bi bi-person-check" /> Review admin</span>
                <span className={styles.chip}><i className="bi bi-plug" /> Endpoint reseller</span>
                <span className={styles.chip}><i className="bi bi-shield-lock" /> Whitelist IP</span>
              </div>
            </div>
            <div className={styles.heroActions}>
              {resellerState.resellerActive ? (
                <Link href="/reseller" className={styles.primaryHeroButton} scroll={false}>
                  <i className="bi bi-speedometer2" />
                  <span>Dashboard</span>
                </Link>
              ) : isPending ? (
                <span className={styles.disabledHeroButton}>
                  <i className="bi bi-hourglass-split" />
                  <span>Menunggu Review</span>
                </span>
              ) : (
                <a href="#reseller-form" className={styles.primaryHeroButton}>
                  <i className="bi bi-send" />
                  <span>Ajukan Akses</span>
                </a>
              )}
              <Link href="/profile" className={styles.ghostHeroButton} scroll={false}>
                <i className="bi bi-arrow-left" />
                <span>Profil</span>
              </Link>
            </div>
          </div>

          <div className={styles.heroStats}>
            <div className={styles.heroStat}>
              <span className={styles.statIcon}><i className="bi bi-person-badge" /></span>
              <small>Role Saat Ini</small>
              <strong className="text-capitalize">{text(resellerState.role || user?.role || "user")}</strong>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.statIcon}><i className="bi bi-toggle-on" /></span>
              <small>Status Reseller</small>
              <strong>{resellerState.resellerActive ? "Aktif" : "Belum Aktif"}</strong>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.statIcon}><i className="bi bi-clock-history" /></span>
              <small>Pengajuan Terakhir</small>
              <strong>{resellerState.request ? formatDate(resellerState.request.createdAt) : "Belum ada"}</strong>
            </div>
          </div>
        </section>

        <div className="row g-3">
          <div className="col-12 col-xl-7 d-grid gap-3">
            <section className={`card border-0 shadow-sm ${styles.sectionCard}`}>
              <div className={`card-body ${styles.sectionBody}`}>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <div>
                    <div className="text-muted small mb-1">Status akun saat ini</div>
                    <div className="fw-bold text-dark text-capitalize">{text(resellerState.role || user?.role || "user")}</div>
                  </div>
                  <div>
                    {resellerState.resellerActive ? (
                      <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">Reseller Aktif</span>
                    ) : (
                      <span className="badge bg-secondary-subtle text-secondary-emphasis border border-secondary-subtle">Belum Reseller</span>
                    )}
                  </div>
                </div>

                {resellerState.request ? (
                  <div className="mt-3 pt-3 border-top">
                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                      <div className="small text-muted">
                        Pengajuan terakhir: {formatDate(resellerState.request.createdAt)}
                      </div>
                      {requestStatusBadge(resellerState.request.status)}
                    </div>
                    {resellerState.request.reviewNote ? (
                      <div className="alert alert-light border mt-3 mb-0">
                        <strong>Catatan admin:</strong> {resellerState.request.reviewNote}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>

            {!resellerState.resellerActive && resellerState.canApply ? (
              <section id="reseller-form" className={`card border-0 shadow-sm ${styles.sectionCard}`}>
                <div className={`card-body ${styles.sectionBody}`}>
                  <h2 className="h6 fw-bold mb-1">Form Pengajuan Reseller</h2>
                  <p className="text-muted small mb-3">
                    Lengkapi data bisnis dengan jelas agar proses review lebih cepat.
                  </p>
                  <form onSubmit={handleSubmit} className="row g-3">
                    <div className="col-12 col-md-6">
                      <label className="form-label">Nama Pemohon</label>
                      <input
                        type="text"
                        className="form-control"
                        value={form.fullName}
                        onChange={(event) => setForm((prev) => ({ ...prev, fullName: event.target.value }))}
                        required
                      />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label">Nama Bisnis / Brand</label>
                      <input
                        type="text"
                        className="form-control"
                        value={form.businessName}
                        onChange={(event) => setForm((prev) => ({ ...prev, businessName: event.target.value }))}
                        required
                      />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label">Kontak Aktif</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Email / Telegram / WhatsApp"
                        value={form.contact}
                        onChange={(event) => setForm((prev) => ({ ...prev, contact: event.target.value }))}
                        required
                      />
                    </div>
                    <div className="col-12 col-md-6">
                      <label className="form-label">Estimasi Order per Bulan (Opsional)</label>
                      <input
                        type="number"
                        min="0"
                        className="form-control"
                        value={form.monthlyOrders}
                        onChange={(event) => setForm((prev) => ({ ...prev, monthlyOrders: event.target.value }))}
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label">Kebutuhan API</label>
                      <textarea
                        rows={3}
                        className="form-control"
                        placeholder="Contoh: butuh endpoint services, countries, providers untuk integrasi panel internal."
                        value={form.useCase}
                        onChange={(event) => setForm((prev) => ({ ...prev, useCase: event.target.value }))}
                        required
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label">Alasan Ingin Upgrade Reseller</label>
                      <textarea
                        rows={4}
                        className="form-control"
                        placeholder="Jelaskan alasan dan rencana penggunaan agar admin bisa review lebih cepat."
                        value={form.reason}
                        onChange={(event) => setForm((prev) => ({ ...prev, reason: event.target.value }))}
                        required
                      />
                    </div>
                    <div className="col-12">
                      <button type="submit" className="btn btn-success w-100" disabled={submitting}>
                        <i className={`bi ${submitting ? "bi-hourglass-split" : "bi-send"} me-2`} />
                        {submitting ? "Mengirim Pengajuan..." : "Kirim Pengajuan Reseller"}
                      </button>
                    </div>
                  </form>
                </div>
              </section>
            ) : null}

            {!resellerState.resellerActive && isPending ? (
              <div className="alert alert-warning border rounded-4 mb-0">
                Pengajuan reseller kamu sedang ditinjau admin. Silakan tunggu proses approve/reject dari panel admin.
              </div>
            ) : null}

            {!resellerState.resellerActive && isRejected ? (
              <div className="alert alert-danger border rounded-4 mb-0">
                Pengajuan reseller sebelumnya ditolak. Kamu bisa kirim ulang form dengan data yang lebih lengkap.
              </div>
            ) : null}

            {resellerState.resellerActive ? (
              <section className={`card border-0 shadow-sm ${styles.sectionCard}`}>
                <div className={`card-body ${styles.sectionBody}`}>
                  <h2 className="h6 fw-bold mb-2">Akun kamu sudah jadi reseller</h2>
                  <p className="text-muted mb-3">
                    Manajemen API key, whitelist IP, dan log request sekarang dipindahkan ke dashboard reseller.
                  </p>
                  <div className="d-flex flex-wrap gap-2">
                    <Link href="/reseller" className="btn btn-warning text-dark" scroll={false}>
                      <i className="bi bi-speedometer2 me-2" />
                      Buka Dashboard Reseller
                    </Link>
                    <Link href="/profile" className="btn btn-outline-secondary" scroll={false}>
                      Kembali ke Profil
                    </Link>
                  </div>
                </div>
              </section>
            ) : null}
          </div>

          <div className="col-12 col-xl-5 d-grid gap-3">
            <section className={`card border-0 shadow-sm ${styles.sectionCard}`}>
              <div className={`card-body ${styles.sectionBody}`}>
                <h2 className="h6 fw-bold mb-3">Kenapa jadi reseller?</h2>
                <ul className={styles.benefitList}>
                  <li>
                    <i className="bi bi-key-fill" />
                    <span>Generate API key sendiri dan rotasi key kapan saja.</span>
                  </li>
                  <li>
                    <i className="bi bi-shield-check" />
                    <span>Proteksi request dengan whitelist IP untuk endpoint API.</span>
                  </li>
                  <li>
                    <i className="bi bi-clock-history" />
                    <span>Pantau log request API dan aktivitas pemakaian key.</span>
                  </li>
                </ul>
              </div>
            </section>

            <section className={`card border-0 shadow-sm ${styles.sectionCard}`}>
              <div className={`card-body ${styles.sectionBody}`}>
                <h2 className="h6 fw-bold mb-3">Alur Review</h2>
                <ol className={styles.timeline}>
                  <li>Isi form pengajuan dengan use-case dan volume order.</li>
                  <li>Admin melakukan validasi kebutuhan bisnis dan kesiapan integrasi.</li>
                  <li>Jika lolos, role akun diubah menjadi reseller.</li>
                  <li>Masuk ke dashboard reseller untuk generate API key.</li>
                </ol>
              </div>
            </section>

            <section className={`card border-0 shadow-sm ${styles.sectionCard}`}>
              <div className={`card-body ${styles.sectionBody}`}>
                <div className={styles.docHeader}>
                  <div>
                    <span>Preview API</span>
                    <h2>Dokumentasi Cepat</h2>
                  </div>
                  <span className={styles.previewBadge}>Aktif setelah approve</span>
                </div>

                <div className={styles.metaBlock}>
                  <small>Base URL</small>
                  <code>{docs.baseUrl}</code>
                </div>
                <div className={styles.metaBlock}>
                  <small>Header Auth</small>
                  <code>{docs.authHeader.format}</code>
                </div>

                <div className={styles.endpointList}>
                  {docs.endpoints.map((endpoint) => (
                    <div key={`${endpoint.method}-${endpoint.path}`} className={styles.endpointItem}>
                      <div className={styles.endpointHead}>
                        <span className={styles.endpointMethod}>{text(endpoint.method || "GET")}</span>
                        <code className={styles.endpointPath}>{text(endpoint.path)}</code>
                      </div>
                      <p>{text(endpoint.description) || "Endpoint reseller API."}</p>
                    </div>
                  ))}
                </div>

                {curlExample ? (
                  <div className={styles.codeWrap}>
                    <small>Contoh Request</small>
                    <pre>
                      <code>{curlExample}</code>
                    </pre>
                  </div>
                ) : null}

                <div className="d-flex flex-wrap gap-2 mt-3">
                  <Link href="/profile" className="btn btn-outline-secondary btn-sm" scroll={false}>
                    Edit Profil
                  </Link>
                  {resellerState.resellerActive ? (
                    <Link href="/reseller" className="btn btn-success btn-sm" scroll={false}>
                      Masuk Dashboard Reseller
                    </Link>
                  ) : (
                    <span className="btn btn-light btn-sm disabled">Dashboard aktif setelah approve</span>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>

      <AppBottomNav active="/profile" user={user} />
    </div>
  );
}
