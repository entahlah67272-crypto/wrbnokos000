import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "400 - Bad Request"
};

export default function BadRequestPage() {
  return (
    <StatusPage
      code="400"
      title="Request Tidak Valid"
      description="Permintaan kamu tidak bisa diproses karena data yang dikirim tidak valid."
      primaryHref="/dashboard"
      primaryLabel="Buka Dashboard"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
