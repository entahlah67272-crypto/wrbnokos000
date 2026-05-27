"use client";

import StatusPage from "@/components/StatusPage";

export default function GlobalErrorPage({ error, reset }) {
  void error;
  void reset;

  return (
    <StatusPage
      code="500"
      title="Server Sedang Bermasalah"
      description="Terjadi kendala di server. Silakan coba lagi beberapa saat."
      primaryHref="/"
      primaryLabel="Ke Beranda"
      secondaryHref="/dashboard"
      secondaryLabel="Buka Dashboard"
    />
  );
}
