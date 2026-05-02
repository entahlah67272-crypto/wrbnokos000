import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "504 - Gateway Timeout"
};

export default function GatewayTimeoutPage() {
  return (
    <StatusPage
      code="504"
      title="Gateway Timeout"
      description="Waktu tunggu ke layanan upstream habis. Coba beberapa saat lagi."
      primaryHref="/dashboard"
      primaryLabel="Coba Lagi"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
