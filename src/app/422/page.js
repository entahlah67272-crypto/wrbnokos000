import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "422 - Unprocessable Entity"
};

export default function UnprocessableEntityPage() {
  return (
    <StatusPage
      code="422"
      title="Data Tidak Dapat Diproses"
      description="Format data valid, tetapi isinya tidak bisa diproses oleh server."
      primaryHref="/dashboard"
      primaryLabel="Perbaiki Data"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
