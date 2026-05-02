import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "429 - Too Many Requests"
};

export default function TooManyRequestsPage() {
  return (
    <StatusPage
      code="429"
      title="Terlalu Banyak Permintaan"
      description="Kamu melakukan terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar dan coba lagi."
      primaryHref="/dashboard"
      primaryLabel="Buka Dashboard"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
