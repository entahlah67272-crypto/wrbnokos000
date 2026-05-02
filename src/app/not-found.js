import StatusPage from "@/components/StatusPage";

export default function NotFoundPage() {
  return (
    <StatusPage
      code="404"
      title="Halaman Tidak Ditemukan"
      description="URL yang kamu buka tidak tersedia atau sudah dipindahkan."
      primaryHref="/"
      primaryLabel="Ke Beranda"
      secondaryHref="/dashboard"
      secondaryLabel="Buka Dashboard"
    />
  );
}
