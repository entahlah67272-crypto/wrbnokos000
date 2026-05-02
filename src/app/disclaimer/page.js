"use client";

import useSiteSettings from "@/hooks/useSiteSettings";
import InfoPage from "@/components/InfoPage";

export default function DisclaimerPage() {
  const settings = useSiteSettings();

  return (
    <InfoPage
      title="Penafian (Disclaimer)"
      lastUpdated="3 April 2026"
      siteName={settings.siteName}
    >
      <section>
        <h4>1. Penggunaan Layanan</h4>
        <p>Layanan yang disediakan oleh {settings.siteName} (&quot;kami&quot;) adalah &quot;sebagaimana adanya&quot;. Kami menyediakan platform untuk perolehan nomor virtual pihak ketiga dan tidak bertanggung jawab atas cara penggunaan nomor tersebut oleh pengguna.</p>
      </section>

      <section>
        <h4>2. Batasan Tanggung Jawab</h4>
        <p>Kami tidak menjamin bahwa layanan akan selalu tersedia tanpa gangguan. Kami tidak bertanggung jawab atas kerugian finansial atau data yang timbul akibat kegagalan penerimaan OTP, pembatasan platform pihak ketiga, atau penyalahgunaan nomor virtual oleh pengguna.</p>
      </section>

      <section>
        <h4>3. Pihak Ketiga</h4>
        <p>Semua nomor virtual disediakan oleh penyedia layanan pihak ketiga (seperti RuangOTP). Segala kegagalan dari sisi penyedia layanan berada di luar kendali kami, namun kami akan berupaya memberikan sistem refund saldo otomatis jika order dibatalkan.</p>
      </section>

      <section>
        <h4>4. Keamanan Akun</h4>
        <p>Pengguna bertanggung jawab penuh atas kerahasiaan password dan aktivitas akun mereka. Kami menyarankan penggunaan login pihak ketiga yang aman (Google/Telegram) jika tersedia.</p>
      </section>

      <section>
        <h4>5. Perubahan</h4>
        <p>Kami berhak mengubah isi Penafian ini sewaktu-waktu tanpa pemberitahuan sebelumnya untuk mengikuti perkembangan hukum dan layanan kami.</p>
      </section>
    </InfoPage>
  );
}

