import StatusPage from "@/components/StatusPage";
import MaintenanceAutoReload from "@/components/MaintenanceAutoReload";
import { readDb } from "@/lib/db";
import { getSiteSettingsFromDb } from "@/lib/site-settings";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export const metadata = {
  title: "503 - Maintenance"
};

export default async function ServiceUnavailablePage() {
  const db = await readDb();
  const siteSettings = getSiteSettingsFromDb(db);
  const maintenanceMessage = siteSettings.maintenanceEnabled
    ? (
      siteSettings.maintenanceMessage ||
      "Layanan sedang maintenance sebentar. Silakan coba lagi beberapa menit ke depan."
    )
    : "Maintenance sudah selesai. Kamu bisa kembali ke beranda dan coba lagi sekarang.";

  return (
    <>
      <MaintenanceAutoReload />
      <StatusPage
        code="503"
        title="Website Sedang Maintenance"
        description={maintenanceMessage}
        primaryHref="/"
        primaryLabel="Coba Lagi"
        secondaryHref="/login"
        secondaryLabel="Masuk Admin"
      />
    </>
  );
}
