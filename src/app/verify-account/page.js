"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";

function VerifyAccountContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  
  const [status, setStatus] = useState("verifying"); // verifying, success, error
  const [message, setMessage] = useState("Sedang memverifikasi akun Anda...");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Token verifikasi tidak ditemukan.");
      return;
    }

    async function verifyAccount() {
      try {
        const response = await fetch("/api/auth/verify-account", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token })
        });

        const data = await response.json();

        if (response.ok) {
          setStatus("success");
          setMessage(data.message || "Akun Anda berhasil diverifikasi!");
          
          // Redirect to dashboard after a short delay
          setTimeout(() => {
            router.push("/dashboard", { scroll: false });
          }, 3000);
        } else {
          setStatus("error");
          setMessage(data.message || "Gagal memverifikasi akun.");
        }
      } catch (error) {
        setStatus("error");
        setMessage("Terjadi kesalahan koneksi saat memverifikasi akun.");
      }
    }

    verifyAccount();
  }, [token, router]);

  return (
    <div className="container d-flex align-items-center justify-content-center min-vh-100 py-5">
      <div className="kv-card kv-card-padded text-center shadow-lg" style={{ maxWidth: "450px", width: "100%", borderRadius: "24px" }}>
        <div className="mb-4">
          {status === "verifying" && (
            <div className="spinner-border text-primary" role="status" style={{ width: "3.5rem", height: "3.5rem" }}>
              <span className="visually-hidden">Loading...</span>
            </div>
          )}
          {status === "success" && (
            <div className="kv-icon-circle bg-success text-white mx-auto mb-3" style={{ width: "80px", height: "80px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "2.5rem" }}>
              <i className="bi bi-person-check-fill"></i>
            </div>
          )}
          {status === "error" && (
            <div className="kv-icon-circle bg-danger text-white mx-auto mb-3" style={{ width: "80px", height: "80px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "2.5rem" }}>
              <i className="bi bi-x-circle-fill"></i>
            </div>
          )}
        </div>

        <h2 className={`h3 mb-3 fw-bold ${status === "error" ? "text-danger" : "text-dark"}`}>
          {status === "verifying" ? "Verifikasi Akun" : status === "success" ? "Verifikasi Berhasil!" : "Verifikasi Gagal"}
        </h2>
        
        <p className="text-muted mb-4 fs-6">
          {message}
        </p>

        {status === "success" && (
          <div className="alert alert-info py-2 small mb-4 rounded-3 border-0 bg-opacity-10 text-primary">
            <i className="bi bi-info-circle me-1"></i> Anda akan dialihkan ke dashboard dalam beberapa detik...
          </div>
        )}

        <div className="d-grid gap-2">
          {status === "success" && (
            <Link href="/dashboard" className="kv-btn kv-btn-primary rounded-pill py-2 shadow-sm" scroll={false}>
              Ke Dashboard Sekarang
            </Link>
          )}
          {status === "error" && (
            <Link href="/login" className="kv-btn kv-btn-primary rounded-pill py-2 shadow-sm" scroll={false}>
              Kembali ke Login
            </Link>
          )}
          <Link href="/" className="kv-btn kv-btn-link text-muted text-decoration-none small" scroll={false}>
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function VerifyAccountPage() {
  return (
    <Suspense fallback={
      <div className="container d-flex align-items-center justify-content-center min-vh-100">
        <div className="spinner-border text-primary" role="status"></div>
      </div>
    }>
      <VerifyAccountContent />
    </Suspense>
  );
}
