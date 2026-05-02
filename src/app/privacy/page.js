import InfoPage from "@/components/InfoPage";

export const metadata = {
  title: "Kebijakan Privasi - ARYASHOP",
  description: "Daftar kebijakan privasi kami untuk pengguna ARYASHOP."
};

export default function PrivacyPolicyPage() {
  return (
    <InfoPage title="Kebijakan Privasi" lastUpdated="3 April 2026">
      <h2 className="h5 fw-bold mb-3">1. Informasi yang Kami Kumpulkan</h2>
      <p>
        Kami mengumpulkan informasi dari Anda saat Anda mendaftar di situs kami, masuk ke akun Anda, melakukan pembelian, dan saat Anda keluar.
        Informasi yang dikumpulkan meliputi nama Anda, alamat email, saldo, dan riwayat pesanan.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">2. Penggunaan Informasi</h2>
      <p>Setiap informasi yang kami kumpulkan dari Anda dapat digunakan untuk:</p>
      <ul>
        <li>Personalisasi pengalaman Anda dan memenuhi kebutuhan individu Anda</li>
        <li>Menyediakan konten iklan yang disesuaikan</li>
        <li>Meningkatkan situs web kami</li>
        <li>Meningkatkan layanan pelanggan dan kebutuhan dukungan Anda</li>
        <li>Menghubungi Anda melalui email</li>
        <li>Mengelola transaksi pengisian saldo dan pembelian nomor virtual</li>
      </ul>

      <h2 className="h5 fw-bold mb-3 mt-4">3. Keamanan E-commerce</h2>
      <p>
        Kami adalah pemilik tunggal dari informasi yang dikumpulkan pada situs ini. Informasi pribadi Anda tidak akan dijual, dipertukarkan, ditransfer,
        atau diberikan kepada perusahaan lain dengan alasan apa pun, tanpa persetujuan Anda, selain dari yang diperlukan untuk memenuhi permintaan dan/atau transaksi,
        misalnya pengiriman pesanan.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">4. Pengungkapan Kepada Pihak Ketiga</h2>
      <p>
        Kami tidak menjual, memperdagangkan, atau memindahkan informasi pribadi Anda ke pihak luar. Ini tidak termasuk pihak ketiga tepercaya yang membantu kami
        dalam mengoperasikan situs web kami atau menjalankan bisnis kami, selama pihak-pihak tersebut setuju untuk menjaga kerahasiaan informasi ini.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">5. Perlindungan Informasi</h2>
      <p>
        Kami menerapkan berbagai langkah keamanan untuk menjaga keamanan informasi pribadi Anda. Kami menggunakan enkripsi kelas atas untuk melindungi informasi sensitif
        yang dikirimkan secara online. Hanya karyawan yang perlu melakukan pekerjaan tertentu (misalnya, penagihan atau layanan pelanggan) yang diberikan akses ke informasi pribadi.
        Komputer/server yang digunakan untuk menyimpan informasi pribadi disimpan dalam lingkungan yang aman.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">6. Apakah Kami Menggunakan Cookie?</h2>
      <p>
        Ya. Cookie kami meningkatkan akses ke situs kami dan mengenali pengunjung yang sering datang. Lebih jauh lagi, cookie kami memperkaya pengalaman pengguna
        dengan melacak dan menargetkan minat mereka. Namun, penggunaan cookie ini sama sekali tidak terkait dengan informasi pribadi apa pun yang dapat diidentifikasi di situs kami.
      </p>

      <h2 className="h5 fw-bold mb-3 mt-4">7. Persetujuan</h2>
      <p>Dengan menggunakan situs kami, Anda menyetujui kebijakan privasi kami.</p>
    </InfoPage>
  );
}
