import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "502 - Bad Gateway"
};

export default function BadGatewayPage() {
  return (
    <StatusPage
      code="502"
      title="Gateway Bermasalah"
      description="Server utama sedang menerima respon tidak valid dari layanan upstream."
      primaryHref="/dashboard"
      primaryLabel="Coba Lagi"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
