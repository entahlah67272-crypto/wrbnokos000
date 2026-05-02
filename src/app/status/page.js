"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from "recharts";

const EMPTY_DOWNTIME = {
  services: {},
  last24Hours: [],
  totalEvents: 0
};

const EMPTY_TRAFFIC = {
  sourceData: "none",
  summary: {
    totalRequests: 0,
    successRequests: 0,
    errorRequests: 0,
    successRate: 0,
    avgResponseTime: 0
  },
  last24Hours: [],
  bySource: {},
  byStatus: {},
  topEndpoints: []
};

const EMPTY_USER_STATS = {
  summary: {
    totalRequests: 0,
    successRequests: 0,
    errorRequests: 0,
    successRate: 0,
    avgResponseTime: 0
  },
  last24Hours: [],
  topEndpoints: []
};

const SERVICE_LABELS = {
  assets: "Asset Server",
  cdn: "CDN Edge",
  database: "Database",
  api: "API Server",
  telegram: "Telegram Bot"
};

const SERVICE_ICONS = {
  assets: "bi-hdd-network",
  cdn: "bi-cloud-arrow-down-fill",
  database: "bi-database-fill",
  api: "bi-globe2",
  telegram: "bi-telegram"
};

function normalizeStatus(value) {
  const normalized = String(value || "").toLowerCase();
  if (normalized === "healthy" || normalized === "warning" || normalized === "unhealthy") {
    return normalized;
  }
  return "warning";
}

function normalizeNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeServices(payload) {
  const raw = Array.isArray(payload?.services) ? payload.services : [];

  return raw
    .map((service) => {
      const name = String(service?.name || "").trim().toLowerCase();
      if (!name) {
        return null;
      }

      return {
        name,
        iconClass: String(service?.iconClass || SERVICE_ICONS[name] || "bi-circle-fill"),
        label: String(service?.label || SERVICE_LABELS[name] || name),
        description: String(service?.description || "-").trim(),
        status: normalizeStatus(service?.status),
        responseTime: Math.max(0, Math.floor(normalizeNumber(service?.responseTime, 0))),
        details: service?.details && typeof service.details === "object" ? service.details : {}
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      const order = ["assets", "cdn", "database", "api", "telegram"];
      const aIndex = order.includes(a.name) ? order.indexOf(a.name) : order.length;
      const bIndex = order.includes(b.name) ? order.indexOf(b.name) : order.length;
      return aIndex - bIndex;
    });
}

function normalizeDowntime(payload) {
  const services = payload?.services && typeof payload.services === "object" ? payload.services : {};
  const last24Hours = Array.isArray(payload?.last24Hours) ? payload.last24Hours : [];

  return {
    services,
    last24Hours,
    totalEvents: Math.max(0, Math.floor(normalizeNumber(payload?.totalEvents, 0)))
  };
}

function normalizeTraffic(payload) {
  const summary = payload?.summary && typeof payload.summary === "object" ? payload.summary : {};

  return {
    sourceData: String(payload?.sourceData || "none"),
    summary: {
      totalRequests: Math.max(0, Math.floor(normalizeNumber(summary?.totalRequests, 0))),
      successRequests: Math.max(0, Math.floor(normalizeNumber(summary?.successRequests, 0))),
      errorRequests: Math.max(0, Math.floor(normalizeNumber(summary?.errorRequests, 0))),
      successRate: Math.max(0, normalizeNumber(summary?.successRate, 0)),
      avgResponseTime: Math.max(0, Math.floor(normalizeNumber(summary?.avgResponseTime, 0)))
    },
    last24Hours: Array.isArray(payload?.last24Hours) ? payload.last24Hours : [],
    bySource: payload?.bySource && typeof payload.bySource === "object" ? payload.bySource : {},
    byStatus: payload?.byStatus && typeof payload.byStatus === "object" ? payload.byStatus : {},
    topEndpoints: Array.isArray(payload?.topEndpoints) ? payload.topEndpoints : []
  };
}

function normalizeUserStats(payload) {
  const summary = payload?.summary && typeof payload.summary === "object" ? payload.summary : {};

  return {
    summary: {
      totalRequests: Math.max(0, Math.floor(normalizeNumber(summary?.totalRequests, 0))),
      successRequests: Math.max(0, Math.floor(normalizeNumber(summary?.successRequests, 0))),
      errorRequests: Math.max(0, Math.floor(normalizeNumber(summary?.errorRequests, 0))),
      successRate: Math.max(0, normalizeNumber(summary?.successRate, 0)),
      avgResponseTime: Math.max(0, Math.floor(normalizeNumber(summary?.avgResponseTime, 0)))
    },
    last24Hours: Array.isArray(payload?.last24Hours) ? payload.last24Hours : [],
    topEndpoints: Array.isArray(payload?.topEndpoints) ? payload.topEndpoints : []
  };
}

function formatMetricNumber(value) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(normalizeNumber(value, 0));
}

function formatMetricPercent(value) {
  const num = Math.max(0, normalizeNumber(value, 0));
  return `${num.toFixed(2)}%`;
}

function statusMeta(status) {
  if (status === "healthy") {
    return {
      icon: "bi-check-circle-fill",
      label: "Normal",
      className: "is-healthy"
    };
  }

  if (status === "warning") {
    return {
      icon: "bi-exclamation-triangle-fill",
      label: "Peringatan",
      className: "is-warning"
    };
  }

  return {
    icon: "bi-x-circle-fill",
    label: "Error",
    className: "is-unhealthy"
  };
}

async function fetchJsonSafe(url, fallbackData) {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

    let data = fallbackData;
    try {
      data = await response.json();
    } catch {
      data = fallbackData;
    }

    return {
      ok: response.ok,
      status: response.status,
      data
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: fallbackData
    };
  }
}

export default function ServerStatusPage() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [downtimeHistory, setDowntimeHistory] = useState(EMPTY_DOWNTIME);
  const [trafficData, setTrafficData] = useState(EMPTY_TRAFFIC);
  const [userStats, setUserStats] = useState(null);
  const [userStatsUnauthorized, setUserStatsUnauthorized] = useState(false);
  const [showHistory, setShowHistory] = useState(null);
  const [statusError, setStatusError] = useState("");

  useEffect(() => {
    let mounted = true;

    const fetchAll = async () => {
      const [statusRes, downtimeRes, trafficRes, userStatsRes] = await Promise.all([
        fetchJsonSafe("/api/health/status", { services: [] }),
        fetchJsonSafe("/api/health/downtime/history", EMPTY_DOWNTIME),
        fetchJsonSafe("/api/health/traffic/history", EMPTY_TRAFFIC),
        fetchJsonSafe("/api/health/user-stats", EMPTY_USER_STATS)
      ]);

      if (!mounted) {
        return;
      }

      const normalizedServices = normalizeServices(statusRes.data);
      setServices(normalizedServices);
      setDowntimeHistory(normalizeDowntime(downtimeRes.data));
      setTrafficData(normalizeTraffic(trafficRes.data));
      setLastUpdate(new Date());

      if (userStatsRes.status === 401) {
        setUserStatsUnauthorized(true);
        setUserStats(null);
      } else {
        setUserStatsUnauthorized(false);
        setUserStats(normalizeUserStats(userStatsRes.data));
      }

      if (!statusRes.ok) {
        setStatusError("Gagal mengambil status service. Data mungkin belum lengkap.");
      } else {
        setStatusError("");
      }

      const unhealthyServices = normalizedServices.filter((item) => item.status !== "healthy");
      if (unhealthyServices.length > 0) {
        unhealthyServices.forEach((service) => {
          fetch("/api/health/downtime", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              service: service.name,
              status: service.status,
              responseTime: service.responseTime
            })
          }).catch(() => {});
        });
      }

      setLoading(false);
    };

    fetchAll();
    const interval = setInterval(fetchAll, 30000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const serviceCounts = useMemo(() => {
    const healthy = services.filter((item) => item.status === "healthy").length;
    const warning = services.filter((item) => item.status === "warning").length;
    const unhealthy = services.filter((item) => item.status === "unhealthy").length;

    return {
      total: services.length,
      healthy,
      warning,
      unhealthy
    };
  }, [services]);

  const allHealthy = services.length > 0 && serviceCounts.unhealthy === 0 && serviceCounts.warning === 0;

  const downtimeServices = useMemo(() => {
    return ["assets", "cdn", "database", "api", "telegram"].map((serviceName) => {
      const stats = downtimeHistory?.services?.[serviceName] || {
        totalIncidents: 0,
        lastIncident: null,
        byHour: {}
      };

      return {
        serviceName,
        label: SERVICE_LABELS[serviceName] || serviceName,
        iconClass: SERVICE_ICONS[serviceName] || "bi-circle-fill",
        stats
      };
    });
  }, [downtimeHistory?.services]);

  return (
    <div className="kv-health-page">
      <div className="kv-health-container">
        <header className="kv-card kv-card-padded kv-health-hero">
          <div className="kv-health-hero-head">
            <span className="kv-health-hero-icon" aria-hidden="true">
              <i className="bi bi-speedometer2" />
            </span>
            <div>
              <h1>Status Server</h1>
              <p>Pantau kesehatan CDN, database, API, Telegram, dan trafik secara real-time.</p>
            </div>
          </div>

          <div className={`kv-health-overall-pill ${allHealthy ? "is-healthy" : "is-warning"}`}>
            <i className={`bi ${allHealthy ? "bi-check-circle-fill" : "bi-exclamation-triangle-fill"}`} />
            <span>{allHealthy ? "Semua service normal" : "Ada service yang perlu perhatian"}</span>
          </div>

          <div className="kv-health-metrics-grid">
            <div className="kv-health-metric-box">
              <small>Total Service</small>
              <strong>{serviceCounts.total}</strong>
            </div>
            <div className="kv-health-metric-box is-healthy">
              <small>Normal</small>
              <strong>{serviceCounts.healthy}</strong>
            </div>
            <div className="kv-health-metric-box is-warning">
              <small>Peringatan</small>
              <strong>{serviceCounts.warning}</strong>
            </div>
            <div className="kv-health-metric-box is-unhealthy">
              <small>Error</small>
              <strong>{serviceCounts.unhealthy}</strong>
            </div>
          </div>

          <div className="kv-health-meta-row">
            <span><i className="bi bi-clock-history" /> Update otomatis tiap 30 detik</span>
            {lastUpdate ? <span>Terakhir update: {lastUpdate.toLocaleTimeString("id-ID")}</span> : null}
          </div>

          {statusError ? (
            <div className="kv-alert kv-alert-danger kv-health-inline-alert">
              <i className="bi bi-exclamation-triangle-fill" />
              <span>{statusError}</span>
            </div>
          ) : null}
        </header>

        <section className="kv-health-section">
          <div className="kv-section-title">
            <i className="bi bi-heart-pulse-fill" />
            <span>Kesehatan Service</span>
          </div>

          {loading ? (
            <div className="kv-card kv-card-padded">
              <div className="kv-empty-state">Memuat data status server...</div>
            </div>
          ) : services.length === 0 ? (
            <div className="kv-card kv-card-padded">
              <div className="kv-empty-state">Belum ada data service. Coba refresh lagi beberapa saat.</div>
            </div>
          ) : (
            <div className="kv-health-service-grid">
              {services.map((service) => {
                const meta = statusMeta(service.status);

                return (
                  <article key={service.name} className={`kv-card kv-card-padded kv-health-service-card ${meta.className}`}>
                    <div className="kv-health-service-head">
                      <div className="kv-health-service-title">
                        <span className="kv-health-service-icon" aria-hidden="true">
                          <i className={`bi ${service.iconClass}`} />
                        </span>
                        <div>
                          <h3>{service.label}</h3>
                          <p>{service.description}</p>
                        </div>
                      </div>

                      <span className={`kv-health-badge ${meta.className}`}>
                        <i className={`bi ${meta.icon}`} />
                        {meta.label}
                      </span>
                    </div>

                    <div className="kv-health-service-response">
                      <small>Response Time</small>
                      <strong>{formatMetricNumber(service.responseTime)} ms</strong>
                    </div>

                    {Object.keys(service.details || {}).length > 0 ? (
                      <div className="kv-health-service-details">
                        {Object.entries(service.details).map(([key, value]) => (
                          <p key={`${service.name}-${key}`}>
                            <span>{key}</span>
                            <strong>{String(value)}</strong>
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="kv-health-section">
          <div className="kv-section-title">
            <i className="bi bi-activity" />
            <span>Riwayat Downtime (30 Hari)</span>
          </div>

          <div className="kv-health-downtime-grid">
            {downtimeServices.map((item) => (
              <article key={item.serviceName} className="kv-card kv-card-padded kv-health-downtime-card">
                <div className="kv-health-downtime-head">
                  <div className="kv-health-service-title">
                    <span className="kv-health-service-icon" aria-hidden="true">
                      <i className={`bi ${item.iconClass}`} />
                    </span>
                    <div>
                      <h3>{item.label}</h3>
                      <p>Total insiden tercatat</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="kv-btn kv-btn-outline kv-btn-sm"
                    onClick={() => setShowHistory(showHistory === item.serviceName ? null : item.serviceName)}
                  >
                    <i className={`bi ${showHistory === item.serviceName ? "bi-eye-slash" : "bi-eye"}`} />
                    {showHistory === item.serviceName ? "Sembunyikan" : "Lihat"}
                  </button>
                </div>

                <div className="kv-health-service-response">
                  <small>Total insiden</small>
                  <strong>{formatMetricNumber(item.stats.totalIncidents || 0)}</strong>
                </div>

                <p className="kv-health-muted-text">
                  {item.stats.lastIncident
                    ? `Terakhir: ${new Date(item.stats.lastIncident).toLocaleString("id-ID")}`
                    : "Belum ada downtime tercatat."}
                </p>

                {showHistory === item.serviceName ? (
                  <div className="kv-health-hour-grid">
                    {(downtimeHistory.last24Hours || []).map((hourItem, index) => (
                      <div
                        key={`${item.serviceName}-${index}`}
                        className={`kv-health-hour-item ${Number(hourItem?.incidents || 0) > 0 ? "is-incidents" : ""}`}
                      >
                        <small>{hourItem?.hour || "-"}</small>
                        <strong>{formatMetricNumber(hourItem?.incidents || 0)}</strong>
                      </div>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <section className="kv-health-section">
          <div className="kv-section-title">
            <i className="bi bi-bar-chart-fill" />
            <span>Statistik Trafik Server</span>
          </div>

          <div className="kv-health-kpi-grid">
            <article className="kv-card kv-card-padded kv-health-kpi-card">
              <small>Total Requests</small>
              <strong>{formatMetricNumber(trafficData.summary.totalRequests)}</strong>
            </article>
            <article className="kv-card kv-card-padded kv-health-kpi-card">
              <small>Success Rate</small>
              <strong className="is-healthy">{formatMetricPercent(trafficData.summary.successRate)}</strong>
            </article>
            <article className="kv-card kv-card-padded kv-health-kpi-card">
              <small>Avg Response</small>
              <strong>{formatMetricNumber(trafficData.summary.avgResponseTime)} ms</strong>
            </article>
            <article className="kv-card kv-card-padded kv-health-kpi-card">
              <small>Error Requests</small>
              <strong className={trafficData.summary.errorRequests > 0 ? "is-unhealthy" : "is-healthy"}>
                {formatMetricNumber(trafficData.summary.errorRequests)}
              </strong>
            </article>
          </div>

          <div className="kv-health-source-note">
            <i className="bi bi-info-circle" />
            <span>
              Sumber data trafik: {trafficData.sourceData === "trafficHistory"
                ? "Log trafik API"
                : trafficData.sourceData === "pageViews"
                  ? "Fallback analytics page views"
                  : "Belum ada data"}
            </span>
          </div>

          {trafficData.summary.totalRequests === 0 ? (
            <div className="kv-card kv-card-padded">
              <div className="kv-empty-state">
                Belum ada trafik tercatat. Data akan muncul otomatis setelah ada request yang masuk.
              </div>
            </div>
          ) : (
            <>
              <div className="kv-card kv-card-padded kv-health-chart-card">
                <div className="kv-health-chart-title">
                  <i className="bi bi-graph-up-arrow" />
                  <span>Trafik per jam (24 jam terakhir)</span>
                </div>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={trafficData.last24Hours || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="time" stroke="#64748b" />
                    <YAxis stroke="#64748b" />
                    <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "8px" }} />
                    <Legend />
                    <Line type="monotone" dataKey="requests" stroke="#2563eb" name="Requests" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="avgResponseTime" stroke="#f59e0b" name="Avg Response (ms)" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="kv-health-chart-grid">
                <div className="kv-card kv-card-padded kv-health-chart-card">
                  <div className="kv-health-chart-title">
                    <i className="bi bi-check2-square" />
                    <span>Perbandingan success vs error</span>
                  </div>
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart
                      data={[
                        {
                          name: "Requests",
                          success: trafficData.summary.successRequests || 0,
                          error: trafficData.summary.errorRequests || 0
                        }
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" stroke="#64748b" />
                      <YAxis stroke="#64748b" />
                      <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "8px" }} />
                      <Legend />
                      <Bar dataKey="success" fill="#16a34a" name="Success (2xx)" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="error" fill="#dc2626" name="Error (4xx+)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="kv-card kv-card-padded kv-health-chart-card">
                  <div className="kv-health-chart-title">
                    <i className="bi bi-diagram-3-fill" />
                    <span>Top endpoints</span>
                  </div>

                  {trafficData.topEndpoints.length === 0 ? (
                    <div className="kv-empty-state">Belum ada endpoint yang tercatat.</div>
                  ) : (
                    <div className="kv-health-endpoint-list">
                      {trafficData.topEndpoints.map((endpoint, index) => (
                        <div key={`${endpoint.endpoint}-${index}`} className="kv-health-endpoint-item">
                          <p>{endpoint.endpoint}</p>
                          <span>{formatMetricNumber(endpoint.count)} req</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        <section className="kv-health-section">
          <div className="kv-section-title">
            <i className="bi bi-person-lines-fill" />
            <span>Statistik Aktivitas Akun</span>
          </div>

          {userStatsUnauthorized ? (
            <div className="kv-card kv-card-padded">
              <div className="kv-empty-state">
                Login dulu untuk melihat statistik request milik akun kamu.
              </div>
              <Link href="/login" className="kv-btn kv-btn-primary kv-btn-full" scroll={false}>
                <i className="bi bi-box-arrow-in-right" /> Masuk
              </Link>
            </div>
          ) : userStats ? (
            <>
              <div className="kv-health-kpi-grid">
                <article className="kv-card kv-card-padded kv-health-kpi-card">
                  <small>Total Requests</small>
                  <strong>{formatMetricNumber(userStats.summary.totalRequests)}</strong>
                </article>
                <article className="kv-card kv-card-padded kv-health-kpi-card">
                  <small>Success Rate</small>
                  <strong className="is-healthy">{formatMetricPercent(userStats.summary.successRate)}</strong>
                </article>
                <article className="kv-card kv-card-padded kv-health-kpi-card">
                  <small>Avg Response</small>
                  <strong>{formatMetricNumber(userStats.summary.avgResponseTime)} ms</strong>
                </article>
                <article className="kv-card kv-card-padded kv-health-kpi-card">
                  <small>Error Requests</small>
                  <strong className={userStats.summary.errorRequests > 0 ? "is-unhealthy" : "is-healthy"}>
                    {formatMetricNumber(userStats.summary.errorRequests)}
                  </strong>
                </article>
              </div>

              {userStats.summary.totalRequests === 0 ? (
                <div className="kv-card kv-card-padded">
                  <div className="kv-empty-state">
                    Belum ada request akun yang tercatat pada log trafik.
                  </div>
                </div>
              ) : (
                <div className="kv-card kv-card-padded kv-health-chart-card">
                  <div className="kv-health-chart-title">
                    <i className="bi bi-clock-history" />
                    <span>Aktivitas per jam (24 jam terakhir)</span>
                  </div>
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={userStats.last24Hours || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="time" stroke="#64748b" />
                      <YAxis stroke="#64748b" />
                      <Tooltip contentStyle={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "8px" }} />
                      <Legend />
                      <Line type="monotone" dataKey="requests" stroke="#2563eb" name="Requests" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="avgResponseTime" stroke="#f59e0b" name="Avg Response (ms)" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </>
          ) : (
            <div className="kv-card kv-card-padded">
              <div className="kv-empty-state">Memuat statistik akun...</div>
            </div>
          )}
        </section>

        <section className="kv-health-section">
          <div className="kv-card kv-card-padded kv-health-info-box">
            <div className="kv-health-chart-title">
              <i className="bi bi-lightbulb-fill" />
              <span>Informasi Penting</span>
            </div>
            <ul>
              <li>Status server diperbarui otomatis setiap 30 detik.</li>
              <li>Cek CDN membaca header edge/cache langsung dari response target.</li>
              <li>Riwayat downtime disimpan hingga 30 hari.</li>
              <li>Jika log trafik khusus kosong, sistem pakai fallback dari page view analytics.</li>
              <li>Statistik akun hanya tampil setelah login.</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
