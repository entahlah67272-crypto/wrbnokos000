import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "403 - Akses Ditolak"
};

export default function ForbiddenPage() {
  return (
    <StatusPage
      code="403"
      title="Akses Ditolak"
      description="Kamu tidak punya izin untuk membuka halaman ini."
      primaryHref="/dashboard"
      primaryLabel="Ke Dashboard"
      secondaryHref="/login"
      secondaryLabel="Masuk Ulang"
    />
  );
}
