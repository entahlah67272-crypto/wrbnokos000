import InfoPage from "@/components/InfoPage";

export const metadata = {
  title: "Syarat & Ketentuan - ARYASHOP",
  description: "Syarat dan ketentuan penggunaan layanan ARYASHOP."
};

export default function TermsPage() {
  return (
    <InfoPage title="Syarat & Ketentuan" lastUpdated="3 April 2026">
      <h2 className="h5 fw-bold mb-3">1. Penerimaan Syarat</h2>
      <p>
        Dengan mengakses dan menggunakan situs web ini, Anda dianggap telah membaca, memahami, dan menyetujui syarat-syarat ini.
        Jika Anda tidak setuju dengan syarat-syarat ini, harap berhenti menggunakan layanan kami.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">2. Layanan ARYASHOP</h2>
      <p>
        ARYASHOP menyediakan layanan penyediaan nomor virtual untuk keperluan verifikasi OTP. Kami bertindak sebagai perantara
        antara penyedia nomor (RuangOTP) dan pengguna akhir. Kami tidak menjamin ketersediaan nomor untuk layanan tertentu setiap saat.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">3. Akun Pengguna</h2>
      <ul>
        <li>Anda bertanggung jawab atas kerahasiaan kata sandi akun Anda.</li>
        <li>Anda dilarang memberikan akses akun Anda kepada orang lain.</li>
        <li>Segala kerugian akibat kelalaian dalam menjaga keamanan akun adalah tanggung jawab pengguna.</li>
      </ul>

      <h2 className="h5 fw-bold mb-3 mt-4">4. Saldo dan Pembelian</h2>
      <ul>
        <li>Saldo yang telah diisi tidak dapat dikembalikan (non-refundable).</li>
        <li>Harga nomor virtual dapat berubah sewaktu-waktu sesuai ketentuan penyedia.</li>
        <li>Jika nomor tidak menerima kode OTP dalam jangka waktu yang ditentukan, saldo akan otomatis dikembalikan (refund) ke akun Anda.</li>
      </ul>

      <h2 className="h5 fw-bold mb-3 mt-4">5. Larangan Penggunaan</h2>
      <p>
        Layanan ARYASHOP dilarang digunakan untuk kegiatan ilegal, penipuan, spamming, atau tindakan lain yang melanggar hukum di Indonesia.
        Kami berhak menangguhkan (suspend) akun yang terindikasi melakukan penyalahgunaan tanpa pemberitahuan sebelumnya.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">6. Batasan Tanggung Jawab</h2>
      <p>
        ARYASHOP tidak bertanggung jawab atas kerugian tidak langsung yang dialami pengguna akibat gagalnya layanan nomor virtual
        atau pemblokiran akun layanan (seperti WhatsApp/Telegram) oleh pihak penyedia layanan tersebut.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">7. Perubahan Syarat</h2>
      <p>
        Kami berhak mengubah syarat dan ketentuan ini sewaktu-waktu. Perubahan akan berlaku segera setelah dipublikasikan di halaman ini.
      </p>
    </InfoPage>
  );
}

