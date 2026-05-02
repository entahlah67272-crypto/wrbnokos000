"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import useSiteSettings from "@/hooks/useSiteSettings";
import { getUiCopy } from "@/lib/ui-copy";
import { showErrorAlert } from "@/lib/sweetalert";
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import Lottie from "lottie-react";
import loadingAnimation from "../../../../loading/loading.json";

// Helper function to safely render values
function safeString(value) {
  if (value === null || value === undefined) return "N/A";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return String(value);
}

export default function AnalyticsPage() {
  const router = useRouter();
  const siteSettings = useSiteSettings();
  const copy = getUiCopy(siteSettings.language);
  const { user, isLoading } = useCurrentUser();
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState("summary");
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    if (isLoading) return;
    if (!user || user.role !== "admin") return;

    fetchAnalytics();
  }, [user, isLoading]);

  useEffect(() => {
    if (!autoRefresh) return;

    const interval = setInterval(() => {
      fetchAnalytics();
    }, 5000);

    return () => clearInterval(interval);
  }, [autoRefresh]);

  async function fetchAnalytics() {
    try {
      setRefreshing(true);
      const response = await fetch("/api/analytics");
      if (!response.ok) {
        throw new Error("Failed to fetch analytics");
      }
      const data = await response.json();
      // Ensure data is properly structured
      setAnalytics({
        summary: data?.summary || {},
        activeVisitors: Array.isArray(data?.activeVisitors) ? data.activeVisitors : [],
        pageStats: Array.isArray(data?.pageStats) ? data.pageStats : [],
        visitorStats: Array.isArray(data?.visitorStats) ? data.visitorStats : [],
        totalRecords: Number(data?.totalRecords) || 0,
        timestamp: String(data?.timestamp) || new Date().toISOString()
      });
    } catch (error) {
      console.error("Error fetching analytics:", error);
      if (!analytics) {
        await showErrorAlert("Error", "Failed to load analytics data");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  if (isLoading) {
    return (
      <div style={{ 
        minHeight: "100vh", 
        display: "flex", 
        alignItems: "center", 
        justifyContent: "center", 
        padding: "24px", 
        background: "radial-gradient(circle at top left, #f8fafc 0%, #f1f5f9 100%)"
      }}>
        <div className="card" style={{ 
          maxWidth: "450px", 
          width: "100%", 
          border: "1px solid rgba(255, 255, 255, 0.7)", 
          borderRadius: "24px",
          background: "rgba(255, 255, 255, 0.8)",
          backdropFilter: "blur(12px)",
          boxShadow: "0 20px 40px -15px rgba(0, 0, 0, 0.1)",
          animation: "appear 0.6s cubic-bezier(0.16, 1, 0.3, 1)"
        }}>
          <div className="card-body text-center" style={{ padding: "60px 40px" }}>
            <div style={{ width: "140px", margin: "0 auto 30px", filter: "drop-shadow(0 10px 15px rgba(0,0,0,0.1))" }}>
              <Lottie animationData={loadingAnimation} loop={true} />
            </div>
            <h4 style={{ fontWeight: "800", color: "#0f172a", marginBottom: "10px" }}>
              {copy.analytics_loading || "Loading..."}
            </h4>
            <p style={{ color: "#64748b", fontWeight: "500", fontSize: "15px" }}>
              {copy.analytics_loadingDesc || "Please wait while we prepare your dashboard"}
            </p>
          </div>
        </div>
        <style>{`
          @keyframes appear {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
          }
        `}</style>
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <div style={{ 
        minHeight: "100vh", 
        display: "flex", 
        alignItems: "center", 
        justifyContent: "center", 
        padding: "24px", 
        background: "radial-gradient(circle at top left, #f8fafc 0%, #f1f5f9 100%)",
        position: "relative",
        overflow: "hidden"
      }}>
        {/* Background Decorative Elements */}
        <div style={{
          position: "absolute",
          top: "-10%",
          right: "-5%",
          width: "400px",
          height: "400px",
          borderRadius: "50%",
          background: "linear-gradient(135deg, rgba(22, 163, 74, 0.05) 0%, rgba(22, 163, 74, 0) 100%)",
          filter: "blur(60px)",
          zIndex: 0
        }} />
        <div style={{
          position: "absolute",
          bottom: "-10%",
          left: "-5%",
          width: "350px",
          height: "350px",
          borderRadius: "50%",
          background: "linear-gradient(135deg, rgba(37, 99, 235, 0.05) 0%, rgba(37, 99, 235, 0) 100%)",
          filter: "blur(60px)",
          zIndex: 0
        }} />

        <div className="card shadow-2xl" style={{ 
          maxWidth: "480px", 
          width: "100%", 
          border: "1px solid rgba(255, 255, 255, 0.7)", 
          borderRadius: "24px",
          background: "rgba(255, 255, 255, 0.8)",
          backdropFilter: "blur(12px)",
          boxShadow: "0 20px 40px -15px rgba(0, 0, 0, 0.1)",
          zIndex: 1,
          animation: "appear 0.6s cubic-bezier(0.16, 1, 0.3, 1)"
        }}>
          <div className="card-body text-center" style={{ padding: "60px 40px" }}>
            <div style={{ 
              width: "100px", 
              height: "100px", 
              background: "rgba(239, 68, 68, 0.1)", 
              borderRadius: "30px", 
              display: "flex", 
              alignItems: "center", 
              justifyContent: "center", 
              margin: "0 auto 30px",
              boxShadow: "0 10px 20px -5px rgba(239, 68, 68, 0.2)",
              transform: "rotate(-5deg)"
            }}>
              <span style={{ fontSize: "44px" }}>🛡️</span>
            </div>
            
            <h2 className="card-title" style={{ 
              color: "#0f172a", 
              fontWeight: "800", 
              marginBottom: "12px",
              fontSize: "28px",
              letterSpacing: "-0.5px"
            }}>
              Access Denied
            </h2>
            
            <p style={{ 
              fontSize: "17px", 
              marginBottom: "12px", 
              color: "#475569", 
              fontWeight: "500",
              lineHeight: "1.6"
            }}>
              {copy.analytics_accessDenied || "Analytics page can only be accessed by administrators."}
            </p>
            
            <p style={{ 
              fontSize: "15px", 
              marginBottom: "36px", 
              color: "#94a3b8",
              lineHeight: "1.5"
            }}>
              Contact admin if you need access to analytics data.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <Link 
                href="/admin" 
                className="btn"
                style={{ 
                  backgroundColor: "#16a34a",
                  color: "white",
                  fontWeight: "700", 
                  padding: "14px 24px",
                  borderRadius: "14px",
                  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                  border: "none",
                  boxShadow: "0 4px 12px rgba(22, 163, 74, 0.2)",
                  fontSize: "15px"
                }}
                onMouseOver={(e) => {
                  e.currentTarget.style.transform = "translateY(-2px)";
                  e.currentTarget.style.boxShadow = "0 6px 16px rgba(22, 163, 74, 0.3)";
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.boxShadow = "0 4px 12px rgba(22, 163, 74, 0.2)";
                }}
              >
                {copy.analytics_backToAdmin || "Go to Dashboard"}
              </Link>
              <Link 
                href="/" 
                className="btn"
                style={{ 
                  backgroundColor: "transparent",
                  color: "#64748b",
                  fontWeight: "700", 
                  padding: "14px 24px",
                  borderRadius: "14px",
                  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                  border: "1px solid #e2e8f0",
                  fontSize: "15px"
                }}
                onMouseOver={(e) => {
                  e.currentTarget.style.backgroundColor = "#f8fafc";
                  e.currentTarget.style.color = "#1e293b";
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                  e.currentTarget.style.color = "#64748b";
                }}
              >
                {copy.nav_home || "Back to Home"}
              </Link>
            </div>
          </div>
        </div>

        <style>{`
          @keyframes appear {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
          }
        `}</style>
      </div>
    );
  }

  if (loading || !analytics) {
    return (
      <div style={{ 
        minHeight: "100vh", 
        display: "flex", 
        alignItems: "center", 
        justifyContent: "center", 
        padding: "24px", 
        background: "radial-gradient(circle at top left, #f8fafc 0%, #f1f5f9 100%)"
      }}>
        <div className="card" style={{ 
          maxWidth: "450px", 
          width: "100%", 
          border: "1px solid rgba(255, 255, 255, 0.7)", 
          borderRadius: "24px",
          background: "rgba(255, 255, 255, 0.8)",
          backdropFilter: "blur(12px)",
          boxShadow: "0 20px 40px -15px rgba(0, 0, 0, 0.1)",
          animation: "appear 0.6s cubic-bezier(0.16, 1, 0.3, 1)"
        }}>
          <div className="card-body text-center" style={{ padding: "60px 40px" }}>
            <div style={{ width: "140px", margin: "0 auto 30px", filter: "drop-shadow(0 10px 15px rgba(0,0,0,0.1))" }}>
              <Lottie animationData={loadingAnimation} loop={true} />
            </div>
            <h4 style={{ fontWeight: "800", color: "#0f172a", marginBottom: "10px" }}>
              {copy.analytics_loading || "Loading Analytics..."}
            </h4>
            <p style={{ color: "#64748b", fontWeight: "500", fontSize: "15px" }}>
              {copy.analytics_loadingDesc || "Fetching the latest data for you..."}
            </p>
          </div>
        </div>
        <style>{`
          @keyframes appear {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
          }
        `}</style>
      </div>
    );
  }

  const tabButtons = [
    { id: "summary", icon: "📊", label: copy.analytics_tab_summary },
    { id: "active", icon: "👥", label: copy.analytics_tab_active },
    { id: "pages", icon: "📄", label: copy.analytics_tab_pages },
    { id: "visitors", icon: "🌐", label: copy.analytics_tab_visitors }
  ];

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f0f4f8", padding: "clamp(16px, 4vw, 30px) clamp(12px, 4vw, 20px)" }}>
      {/* Header */}
      <div style={{ maxWidth: "1400px", margin: "0 auto", marginBottom: "30px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "20px", flexWrap: "wrap" }}>
          <div>
            <h1 style={{ fontSize: "clamp(1.9rem, 6vw, 34px)", fontWeight: "800", color: "#0f172a", marginBottom: "8px", letterSpacing: "-0.5px" }}>
              {copy.analytics_title}
            </h1>
            <p style={{ fontSize: "16px", color: "#64748b", marginBottom: "0", fontWeight: "500" }}>
              {copy.analytics_subtitle}
            </p>
          </div>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: "500", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                style={{ cursor: "pointer" }}
              />
              {copy.analytics_autoRefresh}
            </label>
            <button
              onClick={fetchAnalytics}
              disabled={refreshing}
              style={{
                padding: "10px 16px",
                backgroundColor: refreshing ? "#cbd5e1" : "#16a34a",
                color: "white",
                border: "none",
                borderRadius: "8px",
                cursor: refreshing ? "not-allowed" : "pointer",
                fontWeight: "600",
                fontSize: "14px",
                transition: "background-color 0.3s"
              }}
            >
              <i className="bi bi-arrow-clockwise" style={{ marginRight: "6px" }} />
              {refreshing ? copy.analytics_refreshing : copy.analytics_refresh}
            </button>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div style={{ maxWidth: "1400px", margin: "0 auto", marginBottom: "30px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: "20px" }}>
          <div style={{ padding: "24px", backgroundColor: "#ecfdf5", borderRadius: "16px", border: "1px solid #d1fae5", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
              <div style={{ fontSize: "13px", color: "#059669", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px" }}>
                {copy.analytics_activeNow}
              </div>
              <div style={{ fontSize: "28px" }}>👥</div>
            </div>
            <div style={{ fontSize: "42px", fontWeight: "800", color: "#059669", lineHeight: "1" }}>
              {safeString(analytics?.summary?.activeNow || 0)}
            </div>
          </div>

          <div style={{ padding: "24px", backgroundColor: "#fffbeb", borderRadius: "16px", border: "1px solid #fde68a", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
              <div style={{ fontSize: "13px", color: "#b45309", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px" }}>
                {copy.analytics_views1h}
              </div>
              <div style={{ fontSize: "28px" }}>📊</div>
            </div>
            <div style={{ fontSize: "42px", fontWeight: "800", color: "#b45309", lineHeight: "1" }}>
              {safeString(analytics?.summary?.views1h || 0)}
            </div>
          </div>

          <div style={{ padding: "24px", backgroundColor: "#eff6ff", borderRadius: "16px", border: "1px solid #bfdbfe", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
              <div style={{ fontSize: "13px", color: "#1e40af", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px" }}>
                {copy.analytics_views24h}
              </div>
              <div style={{ fontSize: "28px" }}>📈</div>
            </div>
            <div style={{ fontSize: "42px", fontWeight: "800", color: "#1e40af", lineHeight: "1" }}>
              {safeString(analytics?.summary?.views24h || 0)}
            </div>
          </div>

          <div style={{ padding: "24px", backgroundColor: "#faf5ff", borderRadius: "16px", border: "1px solid #e9d5ff", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
              <div style={{ fontSize: "13px", color: "#7c3aed", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1px" }}>
                {copy.analytics_uniqueVisitors}
              </div>
              <div style={{ fontSize: "28px" }}>🌐</div>
            </div>
            <div style={{ fontSize: "42px", fontWeight: "800", color: "#7c3aed", lineHeight: "1" }}>
              {safeString(analytics?.summary?.uniqueVisitors24h || 0)}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ maxWidth: "1400px", margin: "0 auto", marginBottom: "30px" }}>
        <div style={{ display: "flex", gap: "8px", borderBottom: "2px solid #e2e8f0", overflowX: "auto", paddingBottom: "0" }}>
          {tabButtons.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "14px 20px",
                backgroundColor: activeTab === tab.id ? "#ffffff" : "transparent",
                color: activeTab === tab.id ? "#16a34a" : "#475569",
                border: "none",
                cursor: "pointer",
                fontSize: "15px",
                fontWeight: activeTab === tab.id ? "800" : "600",
                borderBottom: activeTab === tab.id ? "4px solid #16a34a" : "none",
                transition: "all 0.2s",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                whiteSpace: "nowrap"
              }}
              onMouseOver={(e) => {
                if (activeTab !== tab.id) {
                  e.currentTarget.style.color = "#16a34a";
                }
              }}
              onMouseOut={(e) => {
                if (activeTab !== tab.id) {
                  e.currentTarget.style.color = "#64748b";
                }
              }}
            >
              <span style={{ marginTop: "-2px" }}>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div style={{ maxWidth: "1400px", margin: "0 auto" }}>
        {activeTab === "summary" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: "20px" }}>
            {/* Views Trend Chart */}
            <div style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: "16px", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)", border: "1px solid #e2e8f0" }}>
              <h4 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "20px", color: "#0f172a" }}>📈 Tren Kunjungan</h4>
              {analytics?.pageStats && analytics.pageStats.length > 0 ? (
                <div style={{ width: "100%", height: "300px" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.pageStats.slice(0, 8)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="pathname" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip contentStyle={{ backgroundColor: "#1e293b", border: "none", borderRadius: "8px", color: "#fff" }} />
                      <Bar dataKey="views" fill="#16a34a" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p style={{ color: "#64748b", textAlign: "center", padding: "40px 20px", fontWeight: "500" }}>Data tidak tersedia</p>
              )}
            </div>

            {/* Unique Visitors Chart */}
            <div style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: "16px", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)", border: "1px solid #e2e8f0" }}>
              <h4 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "20px", color: "#0f172a" }}>👥 Pengunjung Unik per Halaman</h4>
              {analytics?.pageStats && analytics.pageStats.length > 0 ? (
                <div style={{ width: "100%", height: "300px" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analytics.pageStats.slice(0, 8)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="pathname" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip contentStyle={{ backgroundColor: "#1e293b", border: "none", borderRadius: "8px", color: "#fff" }} />
                      <Line type="monotone" dataKey="uniqueVisitors" stroke="#2563eb" strokeWidth={2} dot={{ fill: "#2563eb", r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p style={{ color: "#64748b", textAlign: "center", padding: "40px 20px", fontWeight: "500" }}>Data tidak tersedia</p>
              )}
            </div>

            {/* Top Pages by Views */}
            <div style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: "16px", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)", border: "1px solid #e2e8f0" }}>
              <h4 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "20px", color: "#0f172a" }}>📄 Halaman Terpopuler</h4>
              {analytics?.pageStats && analytics.pageStats.length > 0 ? (
                <div style={{ width: "100%", height: "300px" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.pageStats.sort((a, b) => b.views - a.views).slice(0, 5)} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 12 }} />
                      <YAxis dataKey="pathname" type="category" tick={{ fontSize: 11 }} width={120} />
                      <Tooltip contentStyle={{ backgroundColor: "#1e293b", border: "none", borderRadius: "8px", color: "#fff" }} />
                      <Bar dataKey="views" fill="#a855f7" radius={[0, 8, 8, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p style={{ color: "#64748b", textAlign: "center", padding: "40px 20px", fontWeight: "500" }}>Data tidak tersedia</p>
              )}
            </div>

            {/* Visitor Distribution Pie Chart */}
            <div style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: "16px", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)", border: "1px solid #e2e8f0" }}>
              <h4 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "20px", color: "#0f172a" }}>🌐 Distribusi Pengunjung</h4>
              {analytics?.visitorStats && analytics.visitorStats.length > 0 ? (
                <div style={{ width: "100%", height: "300px" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie 
                        data={analytics.visitorStats.slice(0, 6)} 
                        dataKey="views" 
                        nameKey="visitorId"
                        cx="50%" 
                        cy="50%" 
                        outerRadius={80}
                        label={{ fontSize: 12 }}
                      >
                        {[0, 1, 2, 3, 4, 5].map((index) => (
                          <Cell key={index} fill={["#16a34a", "#2563eb", "#a855f7", "#d97706", "#dc2626", "#0891b2"][index]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: "#1e293b", border: "none", borderRadius: "8px", color: "#fff" }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p style={{ color: "#64748b", textAlign: "center", padding: "40px 20px", fontWeight: "500" }}>Data tidak tersedia</p>
              )}
            </div>
          </div>
        )}

        {activeTab === "active" && (
          <div style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: "12px", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
            <h3 style={{ fontSize: "20px", fontWeight: "800", marginBottom: "20px", color: "#0f172a", letterSpacing: "-0.3px" }}>
              {copy.analytics_activeVisitorsTitle}
            </h3>
            {analytics?.activeVisitors?.length > 0 ? (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
                  <thead>
                    <tr style={{ borderBottom: "2px solid #e2e8f0" }}>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_visitorId}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_currentPage}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_ipAddress}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_lastSeen}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.activeVisitors.map((visitor, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid #e2e8f0", "&:hover": { backgroundColor: "#f8fafc" } }}>
                        <td style={{ padding: "12px", fontSize: "13px", fontFamily: "monospace", color: "#64748b", wordBreak: "break-all" }}>
                          {safeString(visitor?.visitorId).substring(0, 20)}...
                        </td>
                        <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                          {safeString(visitor?.pathname || "/")}
                        </td>
                        <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                          {safeString(visitor?.ip || "N/A")}
                        </td>
                        <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                          {visitor?.lastSeen ? safeString(new Date(visitor.lastSeen).toLocaleTimeString()) : "N/A"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ padding: "40px 20px", textAlign: "center", color: "#64748b", fontWeight: "500" }}>
                <div style={{ fontSize: "48px", marginBottom: "12px" }}>👤</div>
                {copy.analytics_noActiveVisitors}
              </div>
            )}
          </div>
        )}

        {activeTab === "pages" && (
          <div style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: "12px", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
            <h3 style={{ fontSize: "20px", fontWeight: "800", marginBottom: "20px", color: "#0f172a", letterSpacing: "-0.3px" }}>
              {copy.analytics_pageStatsTitle}
            </h3>
            {analytics?.pageStats?.length > 0 ? (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
                  <thead>
                    <tr style={{ borderBottom: "2px solid #e2e8f0" }}>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_page}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_totalViews}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_uniqueVisitorsCol}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_lastViewed}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.pageStats.map((page, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid #e2e8f0" }}>
                        <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                          {safeString(page?.pathname || "/")}
                        </td>
                        <td style={{ padding: "12px", fontWeight: "600", color: "#16a34a" }}>
                          {safeString(page?.views || 0)}
                        </td>
                        <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                          {safeString(page?.uniqueVisitors || 0)}
                        </td>
                        <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                          {page?.lastViewed ? safeString(new Date(page.lastViewed).toLocaleTimeString()) : "N/A"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ padding: "40px 20px", textAlign: "center", color: "#64748b", fontWeight: "500" }}>
                <div style={{ fontSize: "48px", marginBottom: "12px" }}>📄</div>
                {copy.analytics_noPageViews}
              </div>
            )}
          </div>
        )}

        {activeTab === "visitors" && (
          <div style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: "12px", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
            <h3 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "20px", color: "#1e293b" }}>
              {copy.analytics_allVisitorsTitle}
            </h3>
            {(analytics?.visitorStats || []).length > 0 ? (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ borderBottom: "2px solid #e2e8f0" }}>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_visitorId}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_ip}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_views}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_pagesViewed}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_firstSeen}</th>
                      <th style={{ padding: "14px 12px", textAlign: "left", fontWeight: "700", color: "#0f172a", backgroundColor: "#f1f5f9" }}>{copy.analytics_lastSeen}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics?.visitorStats || []).map((visitor, idx) => {
                      const pages = Array.isArray(visitor?.pages) ? visitor.pages : [];
                      return (
                        <tr key={idx} style={{ borderBottom: "1px solid #e2e8f0" }}>
                          <td style={{ padding: "12px", fontFamily: "monospace", color: "#64748b", wordBreak: "break-all", fontSize: "12px" }}>
                            {safeString(visitor?.visitorId || "").substring(0, 16)}...
                          </td>
                          <td style={{ padding: "12px", color: "#475569" }}>{safeString(visitor?.ip || "N/A")}</td>
                          <td style={{ padding: "12px", fontWeight: "600", color: "#16a34a" }}>{safeString(visitor?.views || 0)}</td>
                          <td style={{ padding: "12px", color: "#475569" }}>{safeString(pages.length)} {copy.analytics_page}</td>
                          <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                            {visitor?.firstSeen ? safeString(new Date(visitor.firstSeen).toLocaleTimeString()) : "N/A"}
                          </td>
                          <td style={{ padding: "12px", color: "#334155", fontWeight: "500" }}>
                            {visitor?.lastSeen ? safeString(new Date(visitor.lastSeen).toLocaleTimeString()) : "N/A"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ padding: "40px 20px", textAlign: "center", color: "#64748b", fontWeight: "500" }}>
                <div style={{ fontSize: "48px", marginBottom: "12px" }}>🌐</div>
                {copy.analytics_noVisitorData}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{ maxWidth: "1400px", margin: "30px auto 0", paddingTop: "20px", borderTop: "1px solid #e2e8f0", textAlign: "center" }}>
        <p style={{ fontSize: "14px", color: "#64748b", marginBottom: "8px", fontWeight: "500" }}>
          {copy.analytics_lastUpdated}: {analytics?.timestamp ? safeString(new Date(analytics.timestamp).toLocaleTimeString()) : "N/A"}
        </p>
        <Link 
          href="/admin" 
          style={{ fontSize: "14px", color: "#16a34a", textDecoration: "none", fontWeight: "600" }}
        >
          {copy.analytics_backToAdmin}
        </Link>
      </div>

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @media (max-width: 600px) {
          table { font-size: 12px !important; }
          table th, table td { padding: 8px !important; }
        }
      `}</style>
    </div>
  );
}
