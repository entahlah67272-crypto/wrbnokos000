import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "405 - Method Not Allowed"
};

export default function MethodNotAllowedPage() {
  return (
    <StatusPage
      code="405"
      title="Metode Tidak Diijinkan"
      description="Metode request yang kamu gunakan tidak diijinkan untuk halaman ini."
      primaryHref="/dashboard"
      primaryLabel="Kembali ke Dashboard"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
