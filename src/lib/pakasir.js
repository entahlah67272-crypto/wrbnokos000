const DEFAULT_BASE_URL = "https://app.pakasir.com";

function parseNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getConfig() {
  const project = process.env.PAKASIR_PROJECT_SLUG?.trim();
  const apiKey = process.env.PAKASIR_API_KEY?.trim();
  const baseUrl = process.env.PAKASIR_BASE_URL?.trim() || DEFAULT_BASE_URL;

  if (!project || !apiKey) {
    const error = new Error("Konfigurasi Pakasir belum lengkap. Isi PAKASIR_PROJECT_SLUG dan PAKASIR_API_KEY.");
    error.status = 500;
    error.source = "pakasir";
    throw error;
  }

  return { project, apiKey, baseUrl };
}

function mapCreateResponse(payload, fallbackOrderId, fallbackAmount) {
  const payment = payload?.payment || payload?.data?.payment || payload;

  return {
    orderId: payment?.order_id || fallbackOrderId,
    amount: parseNumber(payment?.amount, fallbackAmount),
    fee: parseNumber(payment?.fee, 0),
    totalPayment: parseNumber(payment?.total_payment, fallbackAmount),
    paymentMethod: String(payment?.payment_method || ""),
    paymentNumber: String(payment?.payment_number || ""),
    expiredAt: payment?.expired_at || null,
    raw: payment
  };
}

function mapDetailResponse(payload) {
  const transaction = payload?.transaction || payload?.data?.transaction || payload;

  return {
    orderId: transaction?.order_id || "",
    amount: parseNumber(transaction?.amount, 0),
    fee: parseNumber(transaction?.fee, 0),
    totalPayment: parseNumber(transaction?.total_payment, 0),
    paymentMethod: String(transaction?.payment_method || ""),
    paymentNumber: String(transaction?.payment_number || ""),
    status: String(transaction?.status || "").toLowerCase(),
    completedAt: transaction?.completed_at || null,
    createdAt: transaction?.created_at || null,
    expiredAt: transaction?.expired_at || null,
    raw: transaction
  };
}

function mapCancelResponse(payload, fallbackOrderId) {
  const transaction = payload?.transaction || payload?.data?.transaction || payload?.data || payload;

  return {
    orderId: transaction?.order_id || fallbackOrderId,
    status: String(transaction?.status || payload?.status || "canceled").toLowerCase(),
    raw: transaction
  };
}

async function parseResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return response.json();
  }

  const text = await response.text();
  return { message: text };
}

function normalizeApiError(payload, fallbackMessage) {
  return (
    payload?.message ||
    payload?.error ||
    payload?.meta?.message ||
    payload?.data?.message ||
    fallbackMessage ||
    "Gagal memproses transaksi pembayaran."
  );
}

export async function createPakasirTransaction({ method, orderId, amount }) {
  const { project, apiKey, baseUrl } = getConfig();
  const url = `${baseUrl}/api/transactioncreate/${encodeURIComponent(method)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      project,
      order_id: orderId,
      amount,
      api_key: apiKey
    }),
    cache: "no-store"
  });

  const payload = await parseResponse(response);
  if (!response.ok) {
    const error = new Error(normalizeApiError(payload, "Gagal membuat transaksi top up."));
    error.status = response.status;
    error.source = "pakasir";
    throw error;
  }

  return mapCreateResponse(payload, orderId, amount);
}

export async function getPakasirTransactionDetail({ orderId, amount }) {
  const { project, apiKey, baseUrl } = getConfig();
  const params = new URLSearchParams({
    project,
    amount: String(amount),
    order_id: orderId,
    api_key: apiKey
  });

  const url = `${baseUrl}/api/transactiondetail?${params.toString()}`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json"
    },
    cache: "no-store"
  });

  const payload = await parseResponse(response);
  if (!response.ok) {
    const error = new Error(normalizeApiError(payload, "Gagal cek status top up."));
    error.status = response.status;
    error.source = "pakasir";
    throw error;
  }

  return mapDetailResponse(payload);
}

export async function cancelPakasirTransaction({ orderId, amount }) {
  const { project, apiKey, baseUrl } = getConfig();
  const url = `${baseUrl}/api/transactioncancel`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      project,
      order_id: orderId,
      amount,
      api_key: apiKey
    }),
    cache: "no-store"
  });

  const payload = await parseResponse(response);
  if (!response.ok) {
    const error = new Error(normalizeApiError(payload, "Gagal membatalkan transaksi top up."));
    error.status = response.status;
    error.source = "pakasir";
    throw error;
  }

  return mapCancelResponse(payload, orderId);
}
