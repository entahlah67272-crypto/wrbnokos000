import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "500 - Terjadi Gangguan"
};

export default function InternalErrorPage() {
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
