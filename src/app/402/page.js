import StatusPage from "@/components/StatusPage";

export const metadata = {
  title: "402 - Payment Required"
};

export default function PaymentRequiredPage() {
  return (
    <StatusPage
      code="402"
      title="Pembayaran Diperlukan"
      description="Akses ke fitur ini membutuhkan pembayaran atau saldo yang cukup."
      primaryHref="/topup"
      primaryLabel="Isi Saldo"
      secondaryHref="/dashboard"
      secondaryLabel="Ke Dashboard"
    />
  );
}
