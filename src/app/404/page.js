import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "404 - Halaman Tidak Ditemukan"
};

export default function ExplicitNotFoundPage() {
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
