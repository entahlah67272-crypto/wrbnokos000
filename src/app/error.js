"use client";

import Link from "next/link";

export default function GlobalErrorPage({ error, reset }) {
  void error;

  return (
    <div className="kv-status-page">
      <div className="kv-status-card">
        <div className="kv-status-code">500</div>
        <h1>Terjadi Gangguan</h1>
        <p>Sistem sedang mengalami kendala. Coba muat ulang halaman atau kembali ke beranda.</p>
        <div className="kv-status-actions">
          <button type="button" className="kv-btn kv-btn-primary" onClick={reset}>
            Coba Lagi
          </button>
          <Link href="/" className="kv-btn kv-btn-outline">
            Ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}
