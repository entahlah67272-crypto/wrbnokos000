import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "408 - Request Timeout"
};

export default function RequestTimeoutPage() {
  return (
    <StatusPage
      code="408"
      title="Request Timeout"
      description="Permintaan kamu terlalu lama diproses. Silakan coba lagi."
      primaryHref="/dashboard"
      primaryLabel="Coba Lagi"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
