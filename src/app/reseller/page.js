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
    { method: "GET", path: "/api/reseller/v1/balance", description: "Cek saldo reseller (IDR)." },
    { method: "POST", path: "/api/reseller/v1/purchase", description: "Buat order nomor baru." }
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

function buildWhitelistDraftMap(apiKeys) {
  return (Array.isArray(apiKeys) ? apiKeys : []).reduce((accumulator, key) => {
    accumulator[key.id] = Array.isArray(key.allowedIps) ? key.allowedIps.join("\n") : "";
    return accumulator;
  }, {});
}

function buildCurlExample(baseUrl, endpointPath, apiKey = "YOUR_API_KEY", method = "GET") {
  const rawBase = text(baseUrl) || DEFAULT_API_DOCS.baseUrl;
  const rawPath = text(endpointPath);
  let fullPath = rawPath;

  if (!rawPath.startsWith("http://") && !rawPath.startsWith("https://")) {
    if (rawPath.startsWith("/")) {
      try {
        const parsedBase = new URL(rawBase);
        fullPath = `${parsedBase.origin}${rawPath}`;
      } catch {
        fullPath = rawPath;
      }
    } else {
      fullPath = `${rawBase.replace(/\/+$/, "")}/${rawPath.replace(/^\/+/, "")}`;
    }
  }

  const safeMethod = text(method).toUpperCase() || "GET";
  const resolvedApiKey = text(apiKey) || "YOUR_API_KEY";

  return `curl -X ${safeMethod} "${fullPath}" \\
  -H "x-api-key: ${resolvedApiKey}" \\
  -H "Content-Type: application/json"`;
}

async function copyTextToClipboard(value) {
  const content = text(value);
  if (!content || typeof document === "undefined") {
    return false;
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(content);
    return true;
  }

  const input = document.createElement("textarea");
  input.value = content;
  input.setAttribute("readonly", "true");
  input.style.position = "fixed";
  input.style.opacity = "0";
  input.style.pointerEvents = "none";
  document.body.appendChild(input);
  input.focus();
  input.select();

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    document.body.removeChild(input);
  }

  return copied;
}

export default function ResellerDashboardPage() {
  const router = useRouter();
  const maintenanceStatus = useMaintenanceStatus();

  const [loading, setLoading] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [user, setUser] = useState(null);
  const [resellerState, setResellerState] = useState({
    role: "user",
    resellerActive: false,
    request: null
  });
  const [apiDocs, setApiDocs] = useState(DEFAULT_API_DOCS);
  const [apiKeys, setApiKeys] = useState([]);
  const [requestLogs, setRequestLogs] = useState([]);
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [whitelistDrafts, setWhitelistDrafts] = useState({});
  const [issuedApiKey, setIssuedApiKey] = useState("");
  const [copiedState, setCopiedState] = useState("");

  const applyApiKeys = useCallback((keys) => {
    const nextKeys = Array.isArray(keys) ? keys : [];
    setApiKeys(nextKeys);
    setWhitelistDrafts(buildWhitelistDraftMap(nextKeys));
    setSelectedKeyId((previousValue) => {
      if (previousValue && nextKeys.some((item) => item.id === previousValue)) {
        return previousValue;
      }
      return text(nextKeys[0]?.id);
    });
  }, []);

  const loadDashboard = useCallback(async () => {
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
        if (resellerResponse.status === 403) {
          router.replace("/403", { scroll: false });
          return;
        }
        await showErrorAlert(
          "Gagal memuat dashboard reseller",
          formatApiErrorMessage(resellerData, "Data reseller tidak bisa dimuat.")
        );
        return;
      }

      if (!resellerData.resellerActive) {
        router.replace("/upreseller", { scroll: false });
        return;
      }

      const currentUser = meData.user || null;
      setUser(currentUser);
      setResellerState({
        role: text(resellerData.role || currentUser?.role || "user"),
        resellerActive: Boolean(resellerData.resellerActive),
        request: resellerData.request || null
      });
      setApiDocs(resellerData.apiDocs || DEFAULT_API_DOCS);
      applyApiKeys(Array.isArray(resellerData.apiKeys) ? resellerData.apiKeys : []);
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa memuat dashboard reseller.");
    } finally {
      setLoading(false);
    }
  }, [applyApiKeys, router]);

  const refreshApiKeys = useCallback(async () => {
    const response = await fetch("/api/reseller/api-key", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/401", { scroll: false });
      return;
    }

    const data = (await parseJsonResponse(response)) || {};
    if (!response.ok) {
      throw new Error(formatApiErrorMessage(data, "Tidak bisa memuat API key."));
    }

    applyApiKeys(Array.isArray(data.apiKeys) ? data.apiKeys : []);
  }, [applyApiKeys, router]);

  const loadLogs = useCallback(async (keyId = "") => {
    if (!resellerState.resellerActive) {
      return;
    }

    setLoadingLogs(true);
    try {
      const params = new URLSearchParams();
      params.set("limit", "150");
      if (keyId) {
        params.set("keyId", keyId);
      }

      const response = await fetch(`/api/reseller/request-logs?${params.toString()}`, { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/401", { scroll: false });
        return;
      }

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        await showErrorAlert("Gagal memuat log request", formatApiErrorMessage(data, "Log request tidak bisa dimuat."));
        return;
      }

      setRequestLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa memuat log request API.");
    } finally {
      setLoadingLogs(false);
    }
  }, [resellerState.resellerActive, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDashboard();
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [loadDashboard]);

  useEffect(() => {
    if (loading || !resellerState.resellerActive) {
      return;
    }

    const timer = window.setTimeout(() => {
      void loadLogs(selectedKeyId);
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [loading, loadLogs, resellerState.resellerActive, selectedKeyId]);

  const selectedKey = useMemo(() => {
    return apiKeys.find((key) => key.id === selectedKeyId) || apiKeys[0] || null;
  }, [apiKeys, selectedKeyId]);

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
    return buildCurlExample(docs.baseUrl, sampleEndpoint.path, issuedApiKey || "YOUR_API_KEY", sampleEndpoint.method);
  }, [docs.baseUrl, issuedApiKey, sampleEndpoint]);

  const keyCount = apiKeys.length;
  const activeKeyCount = apiKeys.filter((key) => text(key.status).toLowerCase() === "active").length;
  const activeKey = selectedKey && text(selectedKey.status).toLowerCase() === "active" ? selectedKey : null;
  const latestLogTime = requestLogs[0]?.createdAt ? formatDate(requestLogs[0].createdAt) : "Belum ada";

  const handleCopy = useCallback(async (value, token) => {
    const copied = await copyTextToClipboard(value);
    if (!copied) {
      await showErrorAlert("Copy gagal", "Browser tidak mendukung copy otomatis.");
      return;
    }

    setCopiedState(token);
    setTimeout(() => setCopiedState(""), 1600);
  }, []);

  async function handleCreateApiKey(event) {
    event.preventDefault();
    if (busyAction) {
      return;
    }

    setBusyAction("create");
    try {
      const response = await fetch("/api/reseller/api-key", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          label: text(labelInput)
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        await showErrorAlert("Gagal membuat API key", formatApiErrorMessage(data, "API key baru tidak bisa dibuat."));
        return;
      }

      const createdApiKey = text(data.apiKey);
      setIssuedApiKey(createdApiKey);
      setLabelInput("");
      await showSuccessAlert("API key berhasil dibuat", data.message || "Simpan API key yang baru dibuat sekarang.");
      await refreshApiKeys();
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa membuat API key baru.");
    } finally {
      setBusyAction("");
    }
  }

  async function handleRevokeApiKey(key) {
    const keyId = text(key?.id);
    if (!keyId || busyAction) {
      return;
    }

    const confirmation = await showConfirmAlert({
      title: "Nonaktifkan API key ini?",
      text: "Request yang memakai key ini akan ditolak setelah key dinonaktifkan.",
      confirmButtonText: "Ya, Nonaktifkan",
      cancelButtonText: "Batal"
    });
    if (!confirmation?.isConfirmed) {
      return;
    }

    setBusyAction(`revoke:${keyId}`);
    try {
      const response = await fetch("/api/reseller/api-key", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ keyId })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        await showErrorAlert("Gagal menonaktifkan key", formatApiErrorMessage(data, "API key tidak bisa dinonaktifkan."));
        return;
      }

      await showSuccessAlert("API key dinonaktifkan", data.message || "API key berhasil dinonaktifkan.");
      await refreshApiKeys();
      await loadLogs(selectedKeyId === keyId ? "" : selectedKeyId);
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa menonaktifkan API key.");
    } finally {
      setBusyAction("");
    }
  }

  async function handleSaveWhitelist() {
    if (!selectedKey || busyAction) {
      return;
    }

    const keyId = text(selectedKey.id);
    const allowedIps = whitelistDrafts[keyId] || "";

    setBusyAction(`whitelist:${keyId}`);
    try {
      const response = await fetch("/api/reseller/api-key", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          keyId,
          allowedIps
        })
      });

      const data = (await parseJsonResponse(response)) || {};
      if (!response.ok) {
        await showErrorAlert("Gagal update whitelist", formatApiErrorMessage(data, "Whitelist IP tidak bisa disimpan."));
        return;
      }

      await showSuccessAlert("Whitelist diperbarui", data.message || "Whitelist IP berhasil disimpan.");
      await refreshApiKeys();
    } catch {
      await showErrorAlert("Terjadi kesalahan", "Tidak bisa menyimpan whitelist IP.");
    } finally {
      setBusyAction("");
    }
  }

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
          <span>Memuat dashboard reseller...</span>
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
                <i className="bi bi-braces-asterisk" />
                Reseller Console
              </span>
              <h1 className={styles.title}>Dashboard API yang siap dipakai produksi</h1>
              <p className={styles.subtitle}>
                Kelola key, whitelist IP, log request, dan contoh integrasi dalam satu panel yang lebih ringkas.
              </p>
            </div>
            <div className={styles.heroActions}>
              <button type="button" className={styles.primaryHeroButton} onClick={loadDashboard} disabled={Boolean(busyAction)}>
                <i className="bi bi-arrow-clockwise" />
                <span>Refresh</span>
              </button>
              <button type="button" className={styles.ghostHeroButton} onClick={() => handleCopy(docs.baseUrl, "base-url")}>
                <i className={`bi ${copiedState === "base-url" ? "bi-check2" : "bi-link-45deg"}`} />
                <span>{copiedState === "base-url" ? "Tersalin" : "Copy Base URL"}</span>
              </button>
              <Link href="/profile" className={styles.ghostHeroButton} scroll={false}>
                <i className="bi bi-person-circle" />
                <span>Profil</span>
              </Link>
            </div>
          </div>
          <div className={styles.heroStats}>
            <div className={styles.heroStat}>
              <span className={styles.statIcon}><i className="bi bi-person-badge" /></span>
              <small>Role</small>
              <strong className="text-capitalize">{text(resellerState.role || user?.role || "reseller")}</strong>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.statIcon}><i className="bi bi-key" /></span>
              <small>Key Aktif</small>
              <strong>{activeKeyCount}</strong>
            </div>
            <div className={styles.heroStat}>
              <span className={styles.statIcon}><i className="bi bi-activity" /></span>
              <small>Log Terakhir</small>
              <strong>{latestLogTime}</strong>
            </div>
          </div>
        </section>

        <div className="row g-3">
          <div className="col-12 col-xl-8 d-grid gap-3">
            <section className={`card border-0 shadow-sm ${styles.cardBlock}`}>
              <div className="card-body">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                  <h2 className="h6 fw-bold mb-0">Manajemen API Key</h2>
                  <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">
                    {keyCount} key
                  </span>
                </div>

                <form className="row g-2 mb-3" onSubmit={handleCreateApiKey}>
                  <div className="col-12 col-md-8">
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Label API key (opsional), contoh: Production Server"
                      value={labelInput}
                      onChange={(event) => setLabelInput(event.target.value)}
                      maxLength={80}
                    />
                  </div>
                  <div className="col-12 col-md-4">
                    <button type="submit" className="btn btn-success w-100" disabled={busyAction === "create"}>
                      <i className={`bi ${busyAction === "create" ? "bi-hourglass-split" : "bi-plus-circle"} me-2`} />
                      {busyAction === "create" ? "Membuat..." : "Buat API Key"}
                    </button>
                  </div>
                </form>

                {issuedApiKey ? (
                  <div className="alert alert-warning border rounded-4 mb-3">
                    <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2">
                      <div>
                        <div className="fw-bold">API key baru (hanya tampil sekali)</div>
                        <code className={styles.inlineCode}>{issuedApiKey}</code>
                      </div>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-dark btn-sm"
                          onClick={() => handleCopy(issuedApiKey, "issued-key")}
                        >
                          {copiedState === "issued-key" ? "Tersalin" : "Copy Key"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-dark btn-sm"
                          onClick={() => setIssuedApiKey("")}
                        >
                          Sembunyikan
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {apiKeys.length === 0 ? (
                  <div className="text-muted small border rounded-4 p-3">
                    Belum ada API key aktif. Buat key pertama untuk mulai integrasi endpoint reseller.
                  </div>
                ) : (
                  <div className={styles.keyList}>
                    {apiKeys.map((key) => {
                      const keyId = text(key.id);
                      const isSelected = selectedKey?.id === keyId;
                      const keyMask = `${text(key.keyPrefix)}...${text(key.keyLast4)}`;
                      const revokeBusy = busyAction === `revoke:${keyId}`;
                      return (
                        <div key={keyId} className={`${styles.keyItem} ${isSelected ? styles.keyItemActive : ""}`}>
                          <div className="d-flex justify-content-between align-items-start gap-2">
                            <div>
                              <div className="fw-bold">{text(key.label) || "Primary Key"}</div>
                              <div className="small text-muted">{keyMask}</div>
                              <div className="small text-muted">
                                Dibuat: {formatDate(key.createdAt)} | Last used: {formatDate(key.lastUsedAt)}
                              </div>
                            </div>
                            <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">
                              {text(key.status) || "active"}
                            </span>
                          </div>
                          <div className="d-flex flex-wrap gap-2 mt-2">
                            <button
                              type="button"
                              className={`btn btn-sm ${isSelected ? "btn-success" : "btn-outline-success"}`}
                              onClick={() => setSelectedKeyId(keyId)}
                            >
                              {isSelected ? "Key Terpilih" : "Pilih Key"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-secondary btn-sm"
                              onClick={() => handleCopy(keyMask, `mask:${keyId}`)}
                            >
                              {copiedState === `mask:${keyId}` ? "Tersalin" : "Copy Prefix"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm"
                              disabled={revokeBusy}
                              onClick={() => handleRevokeApiKey(key)}
                            >
                              {revokeBusy ? "Memproses..." : "Nonaktifkan"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <section className={`card border-0 shadow-sm ${styles.cardBlock}`}>
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center gap-2 mb-3">
                  <h2 className="h6 fw-bold mb-0">Whitelist IP</h2>
                  {activeKey ? <span className="badge bg-info-subtle text-info-emphasis border border-info-subtle">Key aktif</span> : null}
                </div>

                {activeKey ? (
                  <>
                    <p className="text-muted small mb-2">
                      Satu IP per baris atau pisahkan dengan koma. Biarkan kosong untuk mengizinkan semua IP.
                    </p>
                    <textarea
                      rows={5}
                      className="form-control"
                      value={whitelistDrafts[activeKey.id] || ""}
                      onChange={(event) =>
                        setWhitelistDrafts((previousValue) => ({
                          ...previousValue,
                          [activeKey.id]: event.target.value
                        }))
                      }
                      placeholder={"103.10.20.30\n104.20.10.2"}
                    />
                    <div className="d-flex flex-wrap gap-2 mt-3">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleSaveWhitelist}
                        disabled={busyAction === `whitelist:${activeKey.id}`}
                      >
                        {busyAction === `whitelist:${activeKey.id}` ? "Menyimpan..." : "Simpan Whitelist"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-secondary btn-sm"
                        onClick={() =>
                          setWhitelistDrafts((previousValue) => ({
                            ...previousValue,
                            [activeKey.id]: Array.isArray(activeKey.allowedIps) ? activeKey.allowedIps.join("\n") : ""
                          }))
                        }
                      >
                        Reset Draft
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-muted small border rounded-4 p-3">
                    Pilih API key dulu untuk mengatur whitelist IP.
                  </div>
                )}
              </div>
            </section>

            <section className={`card border-0 shadow-sm ${styles.cardBlock}`}>
              <div className="card-body">
                <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 mb-3">
                  <h2 className="h6 fw-bold mb-0">Request Logs API</h2>
                  <div className="d-flex gap-2">
                    <select
                      className="form-select form-select-sm"
                      value={selectedKeyId}
                      onChange={(event) => setSelectedKeyId(event.target.value)}
                    >
                      <option value="">Semua key</option>
                      {apiKeys.map((key) => (
                        <option key={key.id} value={key.id}>
                          {text(key.label) || "Primary Key"} ({text(key.keyLast4)})
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => loadLogs(selectedKeyId)}>
                      <i className="bi bi-arrow-clockwise me-1" />
                      Refresh
                    </button>
                  </div>
                </div>

                {loadingLogs ? (
                  <div className="text-muted small">Memuat log request...</div>
                ) : requestLogs.length === 0 ? (
                  <div className="text-muted small border rounded-4 p-3">
                    Belum ada aktivitas request API untuk filter ini.
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-sm align-middle mb-0">
                      <thead>
                        <tr>
                          <th>Waktu</th>
                          <th>Method</th>
                          <th>Path</th>
                          <th>IP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {requestLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="small">{formatDate(log.createdAt)}</td>
                            <td>
                              <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">
                                {text(log.method) || "GET"}
                              </span>
                            </td>
                            <td className="small">
                              <code>{`${text(log.path)}${text(log.query)}`}</code>
                            </td>
                            <td className="small">{text(log.ip) || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>

          <div className="col-12 col-xl-4 d-grid gap-3">
            <section className={`card border-0 shadow-sm ${styles.cardBlock}`}>
              <div className="card-body">
                <div className={styles.docHeader}>
                  <div>
                    <span>Integrasi</span>
                    <h2>Dokumentasi Cepat</h2>
                  </div>
                  <button type="button" className={styles.copyIconButton} onClick={() => handleCopy(curlExample || docs.baseUrl, "curl-example")}>
                    <i className={`bi ${copiedState === "curl-example" ? "bi-check2" : "bi-clipboard"}`} />
                    <span>{copiedState === "curl-example" ? "Copied" : "cURL"}</span>
                  </button>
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
                      <div className="d-flex gap-2 align-items-center flex-wrap mb-1">
                        <span className={styles.endpointMethod}>{text(endpoint.method || "GET")}</span>
                        <code className={styles.endpointPath}>{text(endpoint.path)}</code>
                      </div>
                      <p className="small text-muted mb-0">{text(endpoint.description) || "Endpoint reseller."}</p>
                    </div>
                  ))}
                </div>
                {curlExample ? (
                  <div className={styles.codeWrap}>
                    <small>Contoh cURL</small>
                    <pre>
                      <code>{curlExample}</code>
                    </pre>
                  </div>
                ) : null}
              </div>
            </section>

            <section className={`card border-0 shadow-sm ${styles.cardBlock}`}>
              <div className="card-body">
                <h2 className="h6 fw-bold mb-3">Tips Integrasi</h2>
                <ul className={styles.tipList}>
                  <li>Simpan API key di server-side env, jangan expose ke frontend publik.</li>
                  <li>Aktifkan whitelist IP produksi untuk mengurangi risiko abuse.</li>
                  <li>Monitor log request secara rutin untuk mendeteksi error integrasi.</li>
                </ul>
                <div className="d-grid gap-2">
                  <Link href="/topup" className="btn btn-outline-success btn-sm" scroll={false}>
                    Topup Saldo
                  </Link>
                  <Link href="/orders" className="btn btn-outline-secondary btn-sm" scroll={false}>
                    Lihat Riwayat Order
                  </Link>
                </div>
              </div>
            </section>

            {resellerState.request ? (
              <section className={`card border-0 shadow-sm ${styles.cardBlock}`}>
                <div className="card-body">
                  <h2 className="h6 fw-bold mb-2">Riwayat Pengajuan</h2>
                  <p className="small text-muted mb-1">Dikirim: {formatDate(resellerState.request.createdAt)}</p>
                  <p className="small text-muted mb-0">Terakhir update: {formatDate(resellerState.request.updatedAt)}</p>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </main>

      <AppBottomNav active="/profile" user={user} />
    </div>
  );
}
