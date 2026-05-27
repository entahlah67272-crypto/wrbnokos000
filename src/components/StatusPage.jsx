"use client";

import Link from "next/link";

export default function StatusPage({
  code,
  title,
  description,
  primaryHref = "/",
  primaryLabel = "Kembali ke Beranda",
  secondaryHref = "/login",
  secondaryLabel = "Masuk" 
}) {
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
        maxWidth: "500px", 
        width: "100%", 
        border: "1px solid rgba(255, 255, 255, 0.7)", 
        borderRadius: "32px",
        background: "rgba(255, 255, 255, 0.8)",
        backdropFilter: "blur(16px)",
        boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.1)",
        zIndex: 1,
        animation: "appear 0.8s cubic-bezier(0.16, 1, 0.3, 1)"
      }}>
        <div className="card-body text-center" style={{ padding: "60px 40px" }}>
          <div style={{ 
            fontSize: "100px", 
            fontWeight: "900", 
            background: "linear-gradient(135deg, #1e293b 0%, #475569 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            marginBottom: "10px",
            lineHeight: "1",
            letterSpacing: "-4px",
            opacity: "0.9"
          }}>
            {code}
          </div>
          
          <h1 style={{ 
            color: "#0f172a", 
            fontWeight: "800", 
            marginBottom: "16px",
            fontSize: "32px",
            letterSpacing: "-1px"
          }}>
            {title}
          </h1>
          
          <p style={{ 
            fontSize: "17px", 
            marginBottom: "40px", 
            color: "#64748b", 
            fontWeight: "500",
            lineHeight: "1.6"
          }}>
            {description}
          </p>
          
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <Link 
              href={primaryHref} 
              className="btn"
              style={{ 
                backgroundColor: "#16a34a",
                color: "white",
                fontWeight: "700", 
                padding: "16px 24px",
                borderRadius: "16px",
                transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                border: "none",
                boxShadow: "0 4px 12px rgba(22, 163, 74, 0.2)",
                fontSize: "16px"
              }}
            >
              {primaryLabel}
            </Link>
            <Link 
              href={secondaryHref} 
              className="btn"
              style={{ 
                backgroundColor: "transparent",
                color: "#64748b",
                fontWeight: "700", 
                padding: "16px 24px",
                borderRadius: "16px",
                transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                border: "1px solid #e2e8f0",
                fontSize: "16px"
              }}
            >
              {secondaryLabel}
            </Link>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes appear {
          from { opacity: 0; transform: translateY(30px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .btn:hover {
          transform: translateY(-2px);
          filter: brightness(1.05);
        }
      `}</style>
    </div>
  );
}
