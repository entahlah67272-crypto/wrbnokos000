import { normalizeLanguage } from "@/lib/site-settings";

export const TOPUP_METHODS = [
  {
    id: "qris",
    label: {
      id: "QRIS",
      en: "QRIS"
    },
    kind: "qris",
    description: {
      id: "Scan dari semua e-wallet dan mobile banking.",
      en: "Scan from any e-wallet or mobile banking app."
    },
    instructions: {
      id: [
        "Simpan gambar (screenshot) kode QR yang tampil.",
        "Buka aplikasi e-wallet (DANA, OVO, GoPay) atau Mobile Banking Anda.",
        "Pilih menu 'Scan/Bayar' lalu ambil gambar QR dari galeri.",
        "Pastikan data merchant dan nominal pembayaran sudah sesuai.",
        "Masukkan PIN dan selesaikan pembayaran."
      ],
      en: [
        "Save/screenshot the displayed QR code.",
        "Open your e-wallet (DANA, OVO, GoPay) or Mobile Banking app.",
        "Select the 'Scan/Pay' menu and upload the QR image from your gallery.",
        "Confirm the merchant name and amount are correct.",
        "Enter your PIN and complete the payment."
      ]
    },
    icon: "/payment-icon/payment-qris.png"
  },
  {
    id: "bni_va",
    label: {
      id: "BNI Virtual Account",
      en: "BNI Virtual Account"
    },
    kind: "va",
    description: {
      id: "Transfer ke nomor VA BNI otomatis.",
      en: "Transfer to an automatic BNI VA number."
    },
    instructions: {
      id: [
        "Login ke BNI Mobile Banking, Internet Banking, atau ke ATM BNI terdekat.",
        "Pilih menu 'Transfer' -> 'Virtual Account Billing'.",
        "Masukkan nomor Virtual Account yang tertera di atas.",
        "Pastikan nominal bayar muncul sesuai dengan total di invoice.",
        "Konfirmasi transaksi dan simpan bukti bayar."
      ],
      en: [
        "Login to BNI Mobile Banking, Internet Banking, or go to the nearest BNI ATM.",
        "Select the 'Transfer' menu -> 'Virtual Account Billing'.",
        "Enter the Virtual Account number shown above.",
        "Confirm the payment amount matches the invoice total.",
        "Complete the transaction and save the receipt."
      ]
    },
    icon: "/payment-icon/payment-bni.png"
  },
  {
    id: "bri_va",
    label: {
      id: "BRI Virtual Account",
      en: "BRI Virtual Account"
    },
    kind: "va",
    description: {
      id: "Transfer ke nomor VA BRI otomatis.",
      en: "Transfer to an automatic BRI VA number."
    },
    instructions: {
      id: [
        "Login ke aplikasi BRIMO, Internet Banking BRI, atau ke ATM BRI.",
        "Pilih menu 'Pembayaran' -> 'BRIVA'.",
        "Masukkan nomor Virtual Account (BRIVA) yang tertera.",
        "Periksa detail pembayaran dan nominal yang ingin dibayar.",
        "Masukkan PIN Anda dan selesaikan pembayaran."
      ],
      en: [
        "Login to BRIMO app, BRI Internet Banking, or go to a BRI ATM.",
        "Select the 'Payment' menu -> 'BRIVA'.",
        "Enter the Virtual Account (BRIVA) number shown above.",
        "Review the payment details and amount to pay.",
        "Enter your PIN and complete the payment."
      ]
    },
    icon: "/payment-icon/payment-bri.png"
  },
  {
    id: "cimb_niaga_va",
    label: {
      id: "CIMB Niaga Virtual Account",
      en: "CIMB Niaga Virtual Account"
    },
    kind: "va",
    description: {
      id: "Transfer ke nomor VA CIMB otomatis.",
      en: "Transfer to an automatic CIMB VA number."
    },
    instructions: {
      id: [
        "Login ke OCTO Mobile, OCTO Clicks, atau ke ATM CIMB Niaga.",
        "Pilih menu 'Transfer' -> 'Virtual Account'.",
        "Masukkan nomor Virtual Account yang tertera di atas.",
        "Detail tagihan akan muncul, pastikan nominal sudah benar.",
        "Konfirmasi pembayaran untuk mengakhiri transaksi."
      ],
      en: [
        "Login to OCTO Mobile, OCTO Clicks, or go to a CIMB Niaga ATM.",
        "Select the 'Transfer' menu -> 'Virtual Account'.",
        "Enter the Virtual Account number shown above.",
        "Review the billing details and confirm the amount.",
        "Confirm the payment to finish the transaction."
      ]
    },
    icon: "/payment-icon/payment-cimb.png"
  },
  {
    id: "permata_va",
    label: {
      id: "Permata Virtual Account",
      en: "Permata Virtual Account"
    },
    kind: "va",
    description: {
      id: "Transfer ke nomor VA Permata otomatis.",
      en: "Transfer to an automatic Permata VA number."
    },
    instructions: {
      id: [
        "Buka aplikasi PermataMobile X atau gunakan ATM bank manapun.",
        "Jika bank lain, pilih 'Transfer Antar Bank' -> Bank Permata (013).",
        "Masukkan nomor Virtual Account sebagai nomor rekening tujuan.",
        "Nominal harus persis sesuai yang tertera di halaman ini.",
        "Ikuti sisa petunjuk di layar bank Anda sampai berhasil."
      ],
      en: [
        "Open PermataMobile X app or use any bank ATM.",
        "If using another bank, select 'Interbank Transfer' -> Permata Bank (013).",
        "Enter the Virtual Account number as the destination account.",
        "The amount must exactly match the total shown on this page.",
        "Follow the on-screen instructions until the payment succeeds."
      ]
    },
    icon: "/payment-icon/payment-permata.png"
  }
];

export const TOPUP_METHOD_MAP = TOPUP_METHODS.reduce((acc, method) => {
  acc[method.id] = method;
  return acc;
}, {});

function localizeText(value, language) {
  if (!value || typeof value !== "object") {
    return String(value || "");
  }

  const nextLanguage = normalizeLanguage(language);
  return value[nextLanguage] || value.id || "";
}

function localizeMethod(method, language, siteSettings) {
  if (!method) {
    return null;
  }

  const fees = siteSettings?.paymentFees || {};
  const fee = Number(fees[method.id]) || 0;

  return {
    ...method,
    label: localizeText(method.label, language),
    description: localizeText(method.description, language),
    instructions: method.instructions ? localizeText(method.instructions, language) : [],
    fee
  };
}

export function getTopupMethods(language, siteSettings) {
  return TOPUP_METHODS.map((method) => localizeMethod(method, language, siteSettings));
}

export function getTopupMethod(methodId, language, siteSettings) {
  return localizeMethod(TOPUP_METHOD_MAP[methodId] || null, language, siteSettings);
}
