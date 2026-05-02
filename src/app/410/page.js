import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "410 - Gone"
};

export default function GonePage() {
  return (
    <StatusPage
      code="410"
      title="Halaman Sudah Tidak Tersedia"
      description="Konten yang kamu cari sudah dihapus secara permanen."
      primaryHref="/"
      primaryLabel="Ke Beranda"
      secondaryHref="/dashboard"
      secondaryLabel="Buka Dashboard"
    />
  );
}
