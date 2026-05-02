import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "409 - Conflict"
};

export default function ConflictPage() {
  return (
    <StatusPage
      code="409"
      title="Terjadi Konflik Data"
      description="Data yang kamu kirim bentrok dengan data yang sudah ada."
      primaryHref="/dashboard"
      primaryLabel="Ke Dashboard"
      secondaryHref="/profile"
      secondaryLabel="Lihat Profil"
    />
  );
}
