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

const generateSnippets = (baseUrl, endpoint, apiKey) => {
  const { path, method, bodyExample } = endpoint;
  const fullUrl = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  
  const curlBody = bodyExample ? ` \\\n  -d '${JSON.stringify(bodyExample, null, 2)}'` : '';
  const jsBody = bodyExample ? `,\n  body: JSON.stringify(${JSON.stringify(bodyExample, null, 2)})` : '';
  const axiosData = bodyExample ? `,\n      data: ${JSON.stringify(bodyExample, null, 2)}` : '';

  return {
    curl: `curl -X ${method} "${fullUrl}" \\
  -H "x-api-key: ${apiKey}" \\
  -H "Content-Type: application/json"${curlBody}`,
    
    javascript: `const response = await fetch("${fullUrl}", {
  method: "${method}",
  headers: {
    "x-api-key": "${apiKey}",
    "Content-Type": "application/json"
  }${jsBody}
});
const data = await response.json();
console.log(data);`,

    nodejs: `const axios = require('axios');

async function callApi() {
  try {
    const response = await axios({
      method: '${method.toLowerCase()}',
      url: '${fullUrl}',
      headers: {
        'x-api-key': '${apiKey}',
        'Content-Type': 'application/json'
      }${axiosData}
    });
    console.log(response.data);
  } catch (error) {
    console.error(error.response ? error.response.data : error.message);
  }
}

callApi();`
  };
};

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
  
  const [activeTab, setActiveTab] = useState("overview");
  const [apiKeys, setApiKeys] = useState([]);
  const [requestLogs, setRequestLogs] = useState([]);
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [whitelistDrafts, setWhitelistDrafts] = useState({});
  const [issuedApiKey, setIssuedApiKey] = useState("");
  const [copiedState, setCopiedState] = useState("");
  const [apiDocs, setApiDocs] = useState({ endpoints: [] });
  const [expandedEndpoints, setExpandedEndpoints] = useState({});
  const [codeLangs, setCodeLangs] = useState({});
  const [logSearch, setLogSearch] = useState("");

  const applyApiKeys = useCallback((keys) => {
    const nextKeys = Array.isArray(keys) ? keys : [];
    setApiKeys(nextKeys);
    
    const draftMap = nextKeys.reduce((acc, key) => {
      acc[key.id] = Array.isArray(key.allowedIps) ? key.allowedIps.join("\n") : "";
      return acc;
    }, {});
    setWhitelistDrafts(draftMap);
    
    setSelectedKeyId((prev) => {
      if (prev && nextKeys.some((k) => k.id === prev)) return prev;
      return nextKeys[0]?.id || "";
    });
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, resellerRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/reseller/request")
      ]);

      if (meRes.status === 401) return router.replace("/login");
      
      const meData = await meRes.json();
      const resellerData = await resellerRes.json();

      if (!resellerData.resellerActive) return router.replace("/upreseller");

      setUser(meData.user);
      setResellerState({
        role: resellerData.role || "reseller",
        resellerActive: resellerData.resellerActive,
        request: resellerData.request
      });
      setApiDocs(resellerData.apiDocs || { endpoints: [] });
      applyApiKeys(resellerData.apiKeys || []);
    } catch (err) {
      showErrorAlert("Error", "Gagal memuat data dashboard.");
    } finally {
      setLoading(false);
    }
  }, [router, applyApiKeys]);

  const loadLogs = useCallback(async (keyId = "") => {
    setLoadingLogs(true);
    try {
      const url = `/api/reseller/request-logs?limit=150${keyId ? `&keyId=${keyId}` : ""}`;
      const res = await fetch(url);
      const data = await res.json();
      setRequestLogs(data.logs || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (activeTab === "monitoring") loadLogs(selectedKeyId);
  }, [activeTab, selectedKeyId, loadLogs]);

  const handleCopy = async (val, id) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedState(id);
      setTimeout(() => setCopiedState(""), 2000);
    } catch (err) {
      showErrorAlert("Gagal", "Gagal menyalin teks.");
    }
  };

  const toggleEndpoint = (index) => {
    setExpandedEndpoints(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const handleCreateKey = async (e) => {
    e.preventDefault();
    setBusyAction("create");
    try {
      const res = await fetch("/api/reseller/api-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: labelInput })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      
      setIssuedApiKey(data.apiKey);
      setLabelInput("");
      showSuccessAlert("Berhasil", "API Key berhasil dibuat.");
      loadDashboard();
    } catch (err) {
      showErrorAlert("Gagal", err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleRevokeKey = async (id) => {
    const confirm = await showConfirmAlert({
      title: "Revoke API Key?",
      text: "Key ini tidak akan bisa digunakan lagi.",
      icon: "warning"
    });
    if (!confirm.isConfirmed) return;

    setBusyAction(`revoke-${id}`);
    try {
      const res = await fetch("/api/reseller/api-key", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyId: id })
      });
      if (!res.ok) throw new Error("Gagal menghapus key.");
      showSuccessAlert("Berhasil", "API Key dinonaktifkan.");
      loadDashboard();
    } catch (err) {
      showErrorAlert("Error", err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveWhitelist = async (id) => {
    setBusyAction(`whitelist-${id}`);
    try {
      const res = await fetch("/api/reseller/api-key", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyId: id, allowedIps: whitelistDrafts[id] })
      });
      if (!res.ok) throw new Error("Gagal menyimpan whitelist.");
      showSuccessAlert("Berhasil", "Whitelist diperbarui.");
      loadDashboard();
    } catch (err) {
      showErrorAlert("Error", err.message);
    } finally {
      setBusyAction("");
    }
  };

  const filteredLogs = useMemo(() => {
    if (!logSearch) return requestLogs;
    const s = logSearch.toLowerCase();
    return requestLogs.filter(log => 
      log.ip?.toLowerCase().includes(s) || 
      log.path?.toLowerCase().includes(s) || 
      log.userAgent?.toLowerCase().includes(s)
    );
  }, [requestLogs, logSearch]);

  const ipStats = useMemo(() => {
    const stats = {};
    requestLogs.forEach(log => {
      const ip = log.ip || "Unknown";
      if (!stats[ip]) stats[ip] = { count: 0, lastSeen: log.createdAt };
      stats[ip].count++;
    });
    return Object.entries(stats)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 10);
  }, [requestLogs]);

  if (maintenanceStatus.enabled) return <StatusPage code="503" title="Maintenance" description={maintenanceStatus.message} />;
  if (loading) return <div className="d-flex justify-content-center align-items-center vh-100"><div className="spinner-border text-primary" /></div>;

  const activeKey = apiKeys.find(k => k.id === selectedKeyId);
  const activeKeyPrefix = activeKey ? `${activeKey.keyPrefix}...${activeKey.keyLast4}` : "YOUR_API_KEY";

  return (
    <div className={styles.page}>
      <main className={`container py-5 ${styles.main}`}>
        
        {/* Hero Section */}
        <section className={styles.heroCard}>
          <div className={styles.heroTop}>
            <div className={styles.heroCopy}>
              <span className={styles.kicker}>
                <i className="bi bi-shield-lock-fill" /> Reseller Console
              </span>
              <h1 className={styles.title}>API Management</h1>
              <p className={styles.subtitle}>
                Kelola API Key, pantau traffic, dan integrasikan layanan kami ke aplikasi Anda dengan mudah.
              </p>
            </div>
            <div className={styles.heroActions}>
              <button className={styles.primaryHeroButton} onClick={loadDashboard}>
                <i className="bi bi-arrow-clockwise" /> Refresh
              </button>
              <Link href="/profile" className={styles.ghostHeroButton}>
                <i className="bi bi-person-circle" /> Profil
              </Link>
            </div>
          </div>
          
          <div className={styles.heroStats}>
            <div className={styles.heroStat}>
              <div className={styles.statIcon}><i className="bi bi-wallet2" /></div>
              <div>
                <small>Saldo</small>
                <strong>Rp {user?.balance?.toLocaleString("id-ID")}</strong>
              </div>
            </div>
            <div className={styles.heroStat}>
              <div className={styles.statIcon}><i className="bi bi-key-fill" /></div>
              <div>
                <small>API Keys</small>
                <strong>{apiKeys.length} Aktif</strong>
              </div>
            </div>
            <div className={styles.heroStat}>
              <div className={styles.statIcon}><i className="bi bi-activity" /></div>
              <div>
                <small>Usage</small>
                <strong>Live Metrics</strong>
              </div>
            </div>
          </div>
        </section>

        {/* Tabs Navigation */}
        <div className={styles.tabsContainer}>
          <div className={styles.tabsList}>
            {[
              { id: "overview", label: "Overview", icon: "bi-grid-1x2" },
              { id: "keys", label: "API Keys", icon: "bi-key" },
              { id: "docs", label: "Dokumentasi", icon: "bi-file-earmark-code" },
              { id: "monitoring", label: "Monitoring", icon: "bi-shield-check" }
            ].map(tab => (
              <button 
                key={tab.id}
                className={`${styles.tabItem} ${activeTab === tab.id ? styles.tabItemActive : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <i className={`bi ${tab.icon}`} /> {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === "overview" && (
          <div className="row g-4">
            <div className="col-lg-8">
              <section className={styles.cardBlock}>
                <div className={styles.cardHeader}><h2>Status Layanan</h2></div>
                <div className={styles.cardBody}>
                  <p className="text-muted">Semua sistem beroperasi dengan normal. Anda dapat menggunakan semua endpoint API tanpa gangguan.</p>
                  <div className="alert alert-primary d-flex align-items-center gap-3 rounded-4">
                    <i className="bi bi-info-circle-fill fs-4" />
                    <div>
                      <strong>Tips Integrasi:</strong> Gunakan Library Axios atau Fetch API untuk performa terbaik. Jangan lupa melakukan whitelisting IP Server Anda.
                    </div>
                  </div>
                </div>
              </section>
            </div>
            <div className="col-lg-4">
              <section className={styles.cardBlock}>
                <div className={styles.cardHeader}><h2>Quick Links</h2></div>
                <div className={styles.cardBody}>
                  <div className="d-grid gap-2">
                    <Link href="/topup" className="btn btn-outline-primary rounded-3 text-start"><i className="bi bi-plus-circle me-2" /> Topup Saldo</Link>
                    <Link href="/orders" className="btn btn-outline-primary rounded-3 text-start"><i className="bi bi-clock-history me-2" /> Riwayat Order</Link>
                    <button onClick={() => setActiveTab("docs")} className="btn btn-outline-primary rounded-3 text-start"><i className="bi bi-book me-2" /> Baca Docs</button>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {activeTab === "keys" && (
          <div className="row g-4">
            <div className="col-lg-7">
              <section className={styles.cardBlock}>
                <div className={styles.cardHeader}>
                  <h2>Daftar API Key</h2>
                  <button className="btn btn-sm btn-primary rounded-pill px-3" onClick={() => document.getElementById('key-form').scrollIntoView()}>+ Buat Baru</button>
                </div>
                <div className={styles.cardBody}>
                  <div className={styles.keyList}>
                    {apiKeys.length === 0 ? (
                      <div className="text-center py-5 text-muted">Belum ada API Key.</div>
                    ) : (
                      apiKeys.map(key => (
                        <div key={key.id} className={`${styles.keyItem} ${selectedKeyId === key.id ? styles.keyItemActive : ""}`}>
                          <div className={styles.keyInfo}>
                            <h4>{key.label || "Untitled Key"}</h4>
                            <code>{key.keyPrefix}...{key.keyLast4}</code>
                            <p>Dibuat: {formatDate(key.createdAt)}</p>
                          </div>
                          <div className="d-flex gap-2">
                            <button className="btn btn-sm btn-light" onClick={() => setSelectedKeyId(key.id)}>Pilih</button>
                            <button className="btn btn-sm btn-danger" onClick={() => handleRevokeKey(key.id)} disabled={busyAction === `revoke-${key.id}`}><i className="bi bi-trash" /></button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form id="key-form" className="mt-4 pt-4 border-top" onSubmit={handleCreateKey}>
                    <label className="form-label fw-bold">Buat API Key Baru</label>
                    <div className="input-group">
                      <input type="text" className="form-control" placeholder="Label, misal: Server Prod" value={labelInput} onChange={e => setLabelInput(e.target.value)} required />
                      <button className="btn btn-primary" disabled={busyAction === "create"}>Generate</button>
                    </div>
                  </form>

                  {issuedApiKey && (
                    <div className="mt-3 alert alert-warning rounded-4 border-dashed">
                      <p className="small mb-2 fw-bold">SALIN DAN SIMPAN SEKARANG! (Hanya tampil sekali)</p>
                      <div className="d-flex gap-2">
                        <code className="bg-white p-2 rounded border flex-grow-1">{issuedApiKey}</code>
                        <button className="btn btn-dark btn-sm" onClick={() => handleCopy(issuedApiKey, "new-key")}>{copiedState === "new-key" ? "Copied" : "Copy"}</button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>

            <div className="col-lg-5">
              <section className={styles.cardBlock}>
                <div className={styles.cardHeader}><h2>IP Whitelist</h2></div>
                <div className={styles.cardBody}>
                  {activeKey ? (
                    <>
                      <p className="text-muted small mb-3">Batasi penggunaan API Key ini hanya untuk IP tertentu. Kosongkan untuk mengizinkan semua IP.</p>
                      <textarea 
                        className="form-control mb-3" 
                        rows="5" 
                        placeholder="Contoh: 1.2.3.4, 5.6.7.8"
                        value={whitelistDrafts[selectedKeyId] || ""}
                        onChange={e => setWhitelistDrafts({...whitelistDrafts, [selectedKeyId]: e.target.value})}
                      />
                      <button className="btn btn-primary w-100" onClick={() => handleSaveWhitelist(selectedKeyId)} disabled={busyAction === `whitelist-${selectedKeyId}`}>Simpan Perubahan</button>
                    </>
                  ) : (
                    <div className="text-center py-4 text-muted">Pilih API Key untuk melihat whitelist.</div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {activeTab === "docs" && (
          <div className={styles.cardBlock}>
            <div className={styles.cardBody}>
              <div className={styles.docSection}>
                <h3><i className="bi bi-info-circle text-primary" /> Memulai Integrasi</h3>
                <p>Semua request harus menyertakan header <code>x-api-key</code> dengan value API Key Anda. Base URL untuk API ini adalah:</p>
                <div className="bg-dark text-white p-3 rounded-3 mb-4 d-flex justify-content-between align-items-center">
                  <code>{DEFAULT_API_BASE_URL}</code>
                  <button className="btn btn-outline-light btn-sm" onClick={() => handleCopy(DEFAULT_API_BASE_URL, "base")}>Copy</button>
                </div>
              </div>

              <div className={styles.docSection}>
                <h3><i className="bi bi-plug text-warning" /> API Endpoints & Code Snippets</h3>
                <p className="text-muted small mb-4">Klik pada endpoint untuk melihat detail parameter dan contoh kode integrasi.</p>
                
                {apiDocs.endpoints.map((ep, i) => {
                  const isExpanded = expandedEndpoints[i];
                  const snippets = generateSnippets(DEFAULT_API_BASE_URL, ep, activeKeyPrefix);
                  const activeLang = codeLangs[i] || 'curl';
                  
                  return (
                    <div key={i} className={styles.endpointCard}>
                      <button className={styles.endpointToggle} onClick={() => toggleEndpoint(i)}>
                        <span className={`${styles.methodBadge} ${ep.method === 'GET' ? styles.methodGet : styles.methodPost}`}>{ep.method}</span>
                        <span className={styles.endpointPath}>{ep.path.replace(DEFAULT_API_BASE_URL, "")}</span>
                        <i className={`bi bi-chevron-${isExpanded ? 'up' : 'down'} ms-auto text-muted`} />
                      </button>
                      
                      {isExpanded && (
                        <div className={styles.endpointContent}>
                          <p className={styles.endpointDesc}>{ep.description}</p>
                          
                          {ep.params?.length > 0 && (
                            <div className="mb-4">
                              <h5 className="small fw-bold text-uppercase text-muted mb-2">Parameters</h5>
                              <div className={styles.tableContainer}>
                                <table className={styles.table}>
                                  <thead><tr><th>Name</th><th>Type</th><th>Description</th></tr></thead>
                                  <tbody>
                                    {ep.params.map((p, j) => (
                                      <tr key={j}><td><code>{p.name}</code></td><td>{p.type}</td><td>{p.description}</td></tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          <div className="mt-4">
                            <h5 className="small fw-bold text-uppercase text-muted mb-2">Code Examples</h5>
                            <div className="d-flex gap-2 mb-2">
                              {['curl', 'javascript', 'nodejs'].map(lang => (
                                <button 
                                  key={lang}
                                  className={`btn btn-sm ${activeLang === lang ? 'btn-dark' : 'btn-outline-secondary'}`}
                                  onClick={() => setCodeLangs({...codeLangs, [i]: lang})}
                                >
                                  {lang === 'curl' ? 'cURL' : lang === 'javascript' ? 'Fetch' : 'Axios'}
                                </button>
                              ))}
                            </div>
                            
                            <div className={styles.codeBlock}>
                              <div className={styles.codeBlockHeader}>
                                <span className={styles.codeLang}>{activeLang === 'curl' ? 'cURL' : activeLang === 'javascript' ? 'JavaScript Fetch' : 'Node.js Axios'}</span>
                                <button className={styles.codeCopyBtn} onClick={() => handleCopy(snippets[activeLang], `code-${i}-${activeLang}`)}>
                                  {copiedState === `code-${i}-${activeLang}` ? "Copied" : "Copy"}
                                </button>
                              </div>
                              <pre><code>{snippets[activeLang]}</code></pre>
                            </div>
                          </div>

                          {ep.responseExample && (
                            <div className="mt-4">
                              <h5 className="small fw-bold text-uppercase text-muted mb-2">Example Response</h5>
                              <div className={styles.codeBlock}>
                                <pre><code>{JSON.stringify(ep.responseExample, null, 2)}</code></pre>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === "monitoring" && (
          <div className="d-flex flex-column gap-4">
            <div className="row g-4">
              <div className="col-lg-4">
                <section className={styles.cardBlock}>
                  <div className={styles.cardHeader}><h2>Top Access IPs</h2></div>
                  <div className={styles.cardBody}>
                    <div className="list-group list-group-flush">
                      {ipStats.length === 0 ? <p className="text-muted text-center py-3">No data available.</p> : ipStats.map(([ip, stat]) => (
                        <div key={ip} className="list-group-item px-0 d-flex justify-content-between align-items-center">
                          <div>
                            <div className="fw-bold">{ip}</div>
                            <small className="text-muted">Last seen: {formatDate(stat.lastSeen)}</small>
                          </div>
                          <span className="badge bg-primary rounded-pill">{stat.count} req</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
              <div className="col-lg-8">
                <section className={styles.cardBlock}>
                  <div className={styles.cardHeader}>
                    <h2>Traffic Monitoring</h2>
                    <div className="d-flex gap-2">
                      <input 
                        type="text" 
                        className="form-control form-control-sm" 
                        placeholder="Search IP / Path / UA..." 
                        value={logSearch}
                        onChange={e => setLogSearch(e.target.value)}
                      />
                      <button className="btn btn-sm btn-light" onClick={() => loadLogs(selectedKeyId)} disabled={loadingLogs}><i className="bi bi-arrow-repeat" /></button>
                    </div>
                  </div>
                  <div className={styles.cardBody}>
                    <div className="table-responsive">
                      <table className="table table-sm align-middle">
                        <thead>
                          <tr className="small text-uppercase text-muted">
                            <th>Timestamp</th>
                            <th>IP Address</th>
                            <th>Endpoint</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {loadingLogs ? (
                            <tr><td colSpan="4" className="text-center py-5"><div className="spinner-border spinner-border-sm text-primary" /></td></tr>
                          ) : filteredLogs.length === 0 ? (
                            <tr><td colSpan="4" className="text-center py-5">No logs found.</td></tr>
                          ) : (
                            filteredLogs.map(log => (
                              <tr key={log.id}>
                                <td className="small">{formatDate(log.createdAt)}</td>
                                <td>
                                  <div className="fw-bold small">{log.ip}</div>
                                  <div className="text-muted" style={{ fontSize: '0.65rem', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{log.userAgent}</div>
                                </td>
                                <td>
                                  <span className="badge bg-light text-dark me-1">{log.method}</span>
                                  <code className="small">{log.path.replace(DEFAULT_API_BASE_URL, "")}</code>
                                </td>
                                <td><span className="badge bg-success">200</span></td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

      </main>
      <AppBottomNav active="/profile" user={user} />
    </div>
  );
}
