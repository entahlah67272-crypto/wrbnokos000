import { normalizeLanguage } from "@/lib/site-settings";

const TUTORIALS = {
  id: {
    title: "Pusat Tutorial",
    subtitle: "Panduan singkat untuk beli nokos, isi saldo, dan cek OTP dengan aman.",
    cta: "Buka halaman terkait",
    items: [
      {
        id: "buy-nokos",
        icon: "bi-bag-check-fill",
        title: "Cara beli nokos",
        summary: "Ikuti urutan dari pilih negara sampai nomor berhasil dipesan.",
        actionHref: "/dashboard",
        actionLabel: "Buka Dashboard",
        steps: [
          "Masuk ke dashboard lalu pilih negara yang ingin dipakai.",
          "Pilih operator yang tersedia atau gunakan opsi operator bebas.",
          "Cari aplikasi atau layanan yang ingin digunakan.",
          "Cek harga service, lalu klik Order Nomor Sekarang.",
          "Setelah order sukses, nomor akan muncul di bagian status OTP terakhir."
        ]
      },
      {
        id: "topup-balance",
        icon: "bi-wallet2",
        title: "Cara isi saldo",
        summary: "Buat invoice deposit dan selesaikan pembayaran sesuai metode yang dipilih.",
        actionHref: "/topup",
        actionLabel: "Buka Deposit",
        steps: [
          "Masuk ke halaman deposit dari menu bawah atau profile.",
          "Pilih nominal preset atau masukkan jumlah isi saldo manual.",
          "Pilih metode pembayaran QRIS atau Virtual Account.",
          "Klik Buat Invoice lalu selesaikan pembayaran sebelum masa aktif habis.",
          "Tekan tombol Saya Sudah Bayar, Cek Status untuk memperbarui saldo."
        ]
      },
      {
        id: "otp-status",
        icon: "bi-chat-dots-fill",
        title: "Cara cek OTP",
        summary: "Gunakan panel status OTP terakhir untuk memantau kode yang masuk.",
        actionHref: "/dashboard",
        actionLabel: "Lihat Status OTP",
        steps: [
          "Setelah order dibuat, sistem akan memantau status OTP otomatis.",
          "Sistem akan mengecek status OTP secara berkala setiap 5 detik.",
          "Saat OTP masuk, kode dan isi SMS akan tampil di kotak OTP.",
          "Riwayat lengkap order lama tetap bisa dilihat di bagian riwayat order."
        ]
      },
      {
        id: "otp-not-arrived",
        icon: "bi-exclamation-triangle-fill",
        title: "Kenapa OTP bisa tidak masuk?",
        summary: "Ini penyebab paling umum OTP telat atau tidak masuk, plus cara menanganinya.",
        actionHref: "/dashboard",
        actionLabel: "Cek Status OTP",
        steps: [
          "Nomor sedang lambat dari provider: kadang OTP telat karena trafik tinggi. Tunggu 1-5 menit sambil pantau status.",
          "Aplikasi tujuan tidak kirim OTP ke nomor virtual tertentu: beberapa layanan membatasi nomor virtual, jadi OTP memang tidak akan terkirim.",
          "Salah pilih negara/operator/service: kalau tidak sesuai kebutuhan, OTP bisa gagal masuk. Coba order ulang dengan kombinasi lain.",
          "OTP terkirim tapi belum sempat tampil: tetap cek panel status dan riwayat order, karena kadang update datang sedikit terlambat.",
          "Jika status terlalu lama menunggu, batalkan order lalu pilih layanan/operator lain agar proses lebih cepat."
        ]
      },

      {
        id: "pay-qris",
        icon: "bi-qr-code-scan",
        title: "Cara bayar pakai QRIS",
        summary: "Scan kode QR dari aplikasi pembayaran apa pun yang mendukung QRIS.",
        actionHref: "/topup",
        actionLabel: "Bayar QRIS",
        steps: [
          "Dapatkan kode QR dari invoice deposit Anda.",
          "Scan menggunakan DANA, GoPay, OVO, atau Mobile Banking.",
          "Pastikan nominal yang muncul sudah benar.",
          "Selesaikan pembayaran dan tunggu saldo masuk."
        ]
      },
      {
        id: "pay-va",
        icon: "bi-bank",
        title: "Cara bayar Virtual Account",
        summary: "Gunakan nomor VA untuk transfer otomatis tanpa perlu konfirmasi manual.",
        actionHref: "/topup",
        actionLabel: "Bayar VA",
        steps: [
          "Pilih metode Virtual Account (BNI, BRI, dll) saat top up.",
          "Salin nomor VA yang muncul di halaman instruksi.",
          "Gunakan ATM atau M-Banking untuk transfer ke nomor VA tersebut.",
          "Sistem akan memproses saldo Anda setelah dana diterima."
        ]
      }
    ]
  },
  en: {
    title: "Tutorial Center",
    subtitle: "Quick guides for buying numbers, topping up balance, and checking OTP safely.",
    cta: "Open the related page",
    items: [
      {
        id: "buy-nokos",
        icon: "bi-bag-check-fill",
        title: "How to buy numbers",
        summary: "Follow the flow from choosing a country until the number order is created.",
        actionHref: "/dashboard",
        actionLabel: "Open Dashboard",
        steps: [
          "Open the dashboard and choose the country you need.",
          "Pick an available operator or use the any-operator option.",
          "Search for the app or service you want to use.",
          "Review the service price, then click Order Number Now.",
          "Once the order succeeds, the number will appear in the latest OTP status panel."
        ]
      },
      {
        id: "topup-balance",
        icon: "bi-wallet2",
        title: "How to top up balance",
        summary: "Create a deposit invoice and finish the payment with the selected method.",
        actionHref: "/topup",
        actionLabel: "Open Deposit",
        steps: [
          "Open the deposit page from the bottom menu or profile.",
          "Choose a preset amount or enter a custom top-up amount.",
          "Select QRIS or a Virtual Account payment method.",
          "Click Create Invoice and complete the payment before it expires.",
          "Press I've Paid, Check Status to refresh your account balance."
        ]
      },
      {
        id: "otp-status",
        icon: "bi-chat-dots-fill",
        title: "How to check OTP",
        summary: "Use the latest OTP status panel to monitor incoming codes.",
        actionHref: "/dashboard",
        actionLabel: "View OTP Status",
        steps: [
          "After the order is created, the system will monitor OTP status automatically.",
          "The system will check the OTP status periodically every 5 seconds.",
          "When the OTP arrives, the code and SMS content will appear in the OTP box.",
          "Older orders remain available in the order history section."
        ]
      },
      {
        id: "otp-not-arrived",
        icon: "bi-exclamation-triangle-fill",
        title: "Why OTP may not arrive",
        summary: "The most common reasons OTP is delayed or not received, plus what you can do.",
        actionHref: "/dashboard",
        actionLabel: "Check OTP Status",
        steps: [
          "Provider delay: OTP can be late during high traffic. Wait 1-5 minutes while monitoring status.",
          "Target app blocks some virtual numbers: in this case OTP may never be sent to that number.",
          "Wrong country/operator/service selection: mismatch can cause OTP failure. Retry with a different combination.",
          "OTP may be sent but UI updates slightly later: keep checking the OTP panel and order history.",
          "If waiting is too long, cancel the order and try another operator/service for a better success rate."
        ]
      },

      {
        id: "pay-qris",
        icon: "bi-qr-code-scan",
        title: "How to pay with QRIS",
        summary: "Scan the QR code from any payment app that supports QRIS.",
        actionHref: "/topup",
        actionLabel: "Pay QRIS",
        steps: [
          "Get the QR code from your deposit invoice.",
          "Scan it using DANA, GoPay, OVO, or Mobile Banking.",
          "Confirm the displayed amount is correct.",
          "Complete the payment and wait for the balance to arrive."
        ]
      },
      {
        id: "pay-va",
        icon: "bi-bank",
        title: "How to pay Virtual Account",
        summary: "Use a VA number for automatic transfer without manual confirmation.",
        actionHref: "/topup",
        actionLabel: "Pay VA",
        steps: [
          "Select Virtual Account (BNI, BRI, etc.) as the method during top-up.",
          "Copy the VA number displayed on the instructions page.",
          "Use ATM or Mobile Banking to transfer to that VA number.",
          "The system processes your balance once the funds are received."
        ]
      }
    ]
  }
};

export function getTutorialContent(language) {
  return TUTORIALS[normalizeLanguage(language)] || TUTORIALS.id;
}
