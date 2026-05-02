"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  
  const [status, setStatus] = useState("verifying"); // verifying, success, error
  const [message, setMessage] = useState("Sedang memverifikasi email baru Anda...");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Token verifikasi tidak ditemukan.");
      return;
    }

    async function confirmEmail() {
      try {
        const response = await fetch("/api/profile/confirm-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token })
        });

        const data = await response.json();

        if (response.ok) {
          setStatus("success");
          setMessage(data.message || "Email Anda berhasil diperbarui!");
          // Logout or refresh session if needed, but since email changed, 
          // user might stay logged in if session is tied to ID (which it is).
          window.dispatchEvent(new Event("auth-changed"));
        } else {
          setStatus("error");
          setMessage(data.message || "Gagal memverifikasi email.");
        }
      } catch (error) {
        setStatus("error");
        setMessage("Terjadi kesalahan koneksi saat memverifikasi email.");
      }
    }

    confirmEmail();
  }, [token]);

  return (
    <div className="container d-flex align-items-center justify-content-center min-vh-100 py-5">
      <div className="kv-card kv-card-padded text-center shadow-lg" style={{ maxWidth: "450px", width: "100%", borderRadius: "20px" }}>
        <div className="mb-4">
          {status === "verifying" && (
            <div className="spinner-border text-primary" role="status" style={{ width: "3rem", height: "3rem" }}>
              <span className="visually-hidden">Loading...</span>
            </div>
          )}
          {status === "success" && (
            <div className="kv-icon-circle bg-success text-white mx-auto mb-3" style={{ width: "70px", height: "70px", borderRadius: "50%", display: "flex", alignItems: "center", justifyCenter: "center", fontSize: "2rem" }}>
              <i className="bi bi-check-lg" style={{ marginLeft: "auto", marginRight: "auto" }}></i>
            </div>
          )}
          {status === "error" && (
            <div className="kv-icon-circle bg-danger text-white mx-auto mb-3" style={{ width: "70px", height: "70px", borderRadius: "50%", display: "flex", alignItems: "center", justifyCenter: "center", fontSize: "2rem" }}>
              <i className="bi bi-exclamation-triangle" style={{ marginLeft: "auto", marginRight: "auto" }}></i>
            </div>
          )}
        </div>

        <h2 className={`h3 mb-3 fw-bold ${status === "error" ? "text-danger" : "text-dark"}`}>
          {status === "verifying" ? "Verifikasi Email" : status === "success" ? "Berhasil!" : "Terjadi Masalah"}
        </h2>
        
        <p className="text-muted mb-4">
          {message}
        </p>

        <div className="d-grid gap-2">
          {status !== "verifying" && (
            <Link href="/profile" className="kv-btn kv-btn-primary rounded-pill py-2" scroll={false}>
              Kembali ke Profil
            </Link>
          )}
          <Link href="/dashboard" className="kv-btn kv-btn-link text-decoration-none" scroll={false}>
            Ke Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={
      <div className="container d-flex align-items-center justify-content-center min-vh-100">
        <div className="spinner-border text-primary" role="status"></div>
      </div>
    }>
      <VerifyEmailContent />
    </Suspense>
  );
}
