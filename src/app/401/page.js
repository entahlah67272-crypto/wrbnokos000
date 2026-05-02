import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "401 - Belum Login"
};

export default function UnauthorizedPage() {
  return (
    <StatusPage
      code="401"
      title="Kamu Belum Login"
      description="Silakan login dulu untuk mengakses halaman yang kamu tuju."
      primaryHref="/login"
      primaryLabel="Login Sekarang"
      secondaryHref="/"
      secondaryLabel="Ke Beranda"
    />
  );
}
