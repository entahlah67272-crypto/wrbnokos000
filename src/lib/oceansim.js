import axios from "axios";

const DEFAULT_RUANGOTP_BASE_URL = "https://api.ruangotp.site/api/v1";
const DEFAULT_PROVIDER_CACHE_TTL_MS = 30_000;
const providerCache = new Map();

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function cloneValue(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
}

function getProviderCacheTtlMs() {
  const configured = Math.floor(Number(process.env.NOKOS_PROVIDER_CACHE_MS));
  if (Number.isFinite(configured) && configured >= 0) {
    return configured;
  }
  return DEFAULT_PROVIDER_CACHE_TTL_MS;
}

function readProviderCache(key) {
  const ttl = getProviderCacheTtlMs();
  if (!ttl) {
    return null;
  }

  const cached = providerCache.get(key);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt <= Date.now()) {
    providerCache.delete(key);
    return null;
  }

  return cloneValue(cached.value);
}

function writeProviderCache(key, value) {
  const ttl = getProviderCacheTtlMs();
  if (!ttl) {
    return;
  }

  providerCache.set(key, {
    value: cloneValue(value),
    expiresAt: Date.now() + ttl
  });
}

function readFirstText(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

function extractProviderMessage(payload, fallbackMessage = "") {
  if (!payload || typeof payload !== "object") {
    return readFirstText(fallbackMessage);
  }

  return (
    readFirstText(
      payload?.message,
      payload?.error?.message,
      payload?.error_message,
      typeof payload?.error === "string" ? payload.error : "",
      payload?.data?.message
    ) || readFirstText(fallbackMessage)
  );
}

function createRuangOtpError(rawMessage, status = 400, payload = null) {
  const normalized = normalizeText(rawMessage);
  let message = String(rawMessage || "Request ke provider OTP gagal.");

  if (normalized.includes("x-user-id") || normalized.includes("user id")) {
    message = "Konfigurasi RUANGOTP_USER_ID belum benar. Hubungi admin untuk update API.";
  }

  const normalizedStatus = Number(status);
  const safeStatus =
    normalizedStatus === 401 || normalizedStatus === 403
      ? 502
      : Number.isFinite(normalizedStatus) && normalizedStatus >= 400
        ? normalizedStatus
        : 400;
  const error = new Error(message);
  error.status = safeStatus;
  error.payload = payload;
  error.source = "ruangotp";
  return error;
}

function getRuangOtpConfig() {
  const baseUrl = String(process.env.RUANGOTP_BASE_URL || DEFAULT_RUANGOTP_BASE_URL).trim().replace(/\/+$/, "");
  const userId = String(process.env.RUANGOTP_USER_ID || "").trim();

  if (!userId) {
    throw createRuangOtpError("RUANGOTP_USER_ID belum diisi di .env", 500);
  }

  return { baseUrl, userId };
}

async function ruangOtpGet(path, params = {}) {
  const { baseUrl, userId } = getRuangOtpConfig();
  const url = `${baseUrl}${path}`;

  try {
    const response = await axios.get(url, {
      params,
      headers: {
        Accept: "application/json",
        "x-user-id": userId
      },
      timeout: 12000
    });

    const payload = response?.data;
    if (payload?.success !== true) {
      throw createRuangOtpError(
        extractProviderMessage(payload, "Provider OTP mengembalikan response gagal."),
        400,
        payload
      );
    }

    return payload;
  } catch (error) {
    const status = error?.response?.status || error?.status || 502;
    const payload = error?.response?.data || error?.payload || null;
    const message = extractProviderMessage(payload, error?.message || "Gagal menghubungi provider OTP.");
    throw createRuangOtpError(message, status, payload);
  }
}

function normalizeServices(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => ({
      serviceId: String(item?.service_code ?? "").trim(),
      serviceName: String(item?.service_name ?? "").trim(),
      category: String(item?.category ?? "").trim(),
      isActive: item?.status !== 0 && item?.status !== "0" && item?.status !== false
    }))
    .filter((item) => item.serviceId && item.serviceName);
}

function normalizePricelist(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => ({
      providerId: toPositiveInteger(item?.provider_id),
      serverId: toPositiveInteger(item?.server_id),
      stock: Math.max(0, Math.floor(Number(item?.stock) || 0)),
      price: toPositiveInteger(item?.price),
      priceFormat: String(item?.price_format || "").trim()
    }))
    .filter((item) => item.providerId > 0)
    .sort((a, b) => a.price - b.price);
}

function normalizeCountries(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => {
      const numberId = toPositiveInteger(item?.number_id);
      const name = String(item?.name || "").trim();
      const pricelist = normalizePricelist(item?.pricelist);

      return {
        id: numberId,
        numberId,
        name,
        prefix: String(item?.prefix || "").trim(),
        stockTotal: Math.max(0, Math.floor(Number(item?.stock_total) || 0)),
        pricelist
      };
    })
    .filter((item) => item.numberId > 0 && item.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeOperators(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => {
      const operatorId = String(item?.operator_id ?? item?.operatorId ?? item?.id ?? item?.name ?? "").trim();
      const name = String(item?.name ?? item?.operator_name ?? item?.operator ?? item?.operatorId ?? item?.id ?? "").trim();

      return {
        id: operatorId || name,
        operatorId: operatorId || name,
        name: name || operatorId,
        image: String(item?.image || "").trim()
      };
    })
    .filter((item) => item.operatorId);
}

function normalizeOrderStatus(rawStatus) {
  const normalized = normalizeText(rawStatus);
  if (normalized === "completed" || normalized === "received") {
    return "received";
  }

  if (normalized === "active" || normalized === "pending" || normalized === "waiting" || normalized === "processing") {
    return "waiting";
  }

  if (normalized === "canceled" || normalized === "cancelled" || normalized === "cancel") {
    return "canceled";
  }

  if (normalized === "expired" || normalized === "failed" || normalized === "timeout") {
    return "failed";
  }

  return "waiting";
}

function shouldRetryCancelWithSetStatus(error) {
  const status = Number(error?.status || 0);
  const message = normalizeText(error?.message);

  if (status === 404 || status === 405) {
    return true;
  }

  return (
    message.includes("endpoint") ||
    message.includes("not found") ||
    message.includes("tidak ditemukan") ||
    message.includes("unsupported") ||
    message.includes("not support")
  );
}

export function extractOtpCode(sms) {
  const message = String(sms || "").trim();
  if (!message) {
    return "";
  }

  const directMatch = message.match(/\b(\d{4,8})\b/);
  if (directMatch?.[1]) {
    return directMatch[1];
  }

  const groupedMatches = message.match(/\d(?:[\s-]?\d){3,7}/g) || [];
  for (const candidate of groupedMatches) {
    const digits = candidate.replace(/\D/g, "");
    if (digits.length >= 4 && digits.length <= 8) {
      return digits;
    }
  }

  return "";
}

export function getOceanSimOrderPrice() {
  return 0;
}

export async function getOceanSimServices() {
  const cacheKey = "ruangotp:services";
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await ruangOtpGet("/services/list");
  const services = normalizeServices(payload?.data);
  writeProviderCache(cacheKey, services);
  return services;
}

export async function getOceanSimCountries(serviceId) {
  const normalizedServiceId = String(serviceId || "").trim();
  if (!normalizedServiceId) {
    throw createRuangOtpError("Service id wajib diisi.", 400);
  }

  const cacheKey = `ruangotp:countries:${normalizedServiceId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await ruangOtpGet("/countries/list", {
    service_id: normalizedServiceId
  });

  const countries = normalizeCountries(payload?.data);
  writeProviderCache(cacheKey, countries);
  return countries;
}

export async function getOceanSimProviders(countryName, providerId) {
  const normalizedCountry = String(countryName || "").trim();
  const normalizedProviderId = toPositiveInteger(providerId);

  if (!normalizedCountry) {
    throw createRuangOtpError("Nama negara wajib diisi.", 400);
  }

  if (!normalizedProviderId) {
    throw createRuangOtpError("Provider id wajib diisi.", 400);
  }

  const cacheKey = `ruangotp:operators:${normalizedCountry.toLowerCase()}:${normalizedProviderId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await ruangOtpGet("/operators/list", {
    country: normalizedCountry,
    provider_id: normalizedProviderId
  });

  const providers = normalizeOperators(payload?.data);
  writeProviderCache(cacheKey, providers);
  return providers;
}

export async function createOceanSimOrder({ numberId, providerId, operatorId, expectedPrice }) {
  const normalizedNumberId = toPositiveInteger(numberId);
  const normalizedProviderId = toPositiveInteger(providerId);
  const normalizedOperatorId = String(operatorId || "").trim();
  const normalizedExpectedPrice = toPositiveInteger(expectedPrice);

  if (!normalizedNumberId) {
    throw createRuangOtpError("Number id tidak valid.", 400);
  }

  if (!normalizedProviderId) {
    throw createRuangOtpError("Provider id tidak valid.", 400);
  }

  if (!normalizedOperatorId) {
    throw createRuangOtpError("Operator wajib dipilih.", 400);
  }

  const orderParams = {
    number_id: normalizedNumberId,
    provider_id: normalizedProviderId,
    operator_id: normalizedOperatorId
  };
  if (normalizedExpectedPrice) {
    orderParams.expected_price = normalizedExpectedPrice;
  }

  let payload;
  try {
    payload = await ruangOtpGet("/orders/buy", orderParams);
  } catch (error) {
    const shouldRetryWithoutExpectedPrice =
      normalizedExpectedPrice > 0 && normalizeText(error?.message).includes("expected_price");
    if (!shouldRetryWithoutExpectedPrice) {
      throw error;
    }

    payload = await ruangOtpGet("/orders/buy", {
      number_id: normalizedNumberId,
      provider_id: normalizedProviderId,
      operator_id: normalizedOperatorId
    });
  }

  const order = payload?.data;
  const orderId = String(order?.order_id || "").trim();
  const number = String(order?.phone_number || order?.number || "").trim();
  if (!orderId || !number) {
    throw createRuangOtpError("Response order provider tidak lengkap.", 502, payload);
  }

  return {
    orderId,
    number,
    status: "waiting",
    sms: "",
    otpCode: "",
    price: toPositiveInteger(order?.price),
    remainingBalance: toPositiveInteger(order?.remaining_balance)
  };
}

export async function getOceanSimOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createRuangOtpError("Order id tidak valid.", 400);
  }

  const payload = await ruangOtpGet("/orders/check-status", {
    order_id: normalizedOrderId
  });

  const data = payload?.data;
  const resolvedOrderId = String(data?.order_id || "").trim();
  if (!resolvedOrderId) {
    throw createRuangOtpError("Response status provider tidak lengkap.", 502, payload);
  }

  const number = String(data?.phone_number || data?.number || "").trim();
  const smsMessage = String(data?.otp_msg || data?.sms || data?.message || "").trim();
  const otpCode = String(data?.otp_code || "").trim() || extractOtpCode(smsMessage);
  const sms = smsMessage || (otpCode ? `Kode OTP: ${otpCode}` : "");

  return {
    orderId: resolvedOrderId,
    number,
    status: normalizeOrderStatus(data?.status),
    sms,
    otpCode
  };
}

export async function setOceanSimOrderStatus(orderId, status) {
  const normalizedOrderId = String(orderId || "").trim();
  const normalizedStatus = normalizeText(status);

  if (!normalizedOrderId) {
    throw createRuangOtpError("Order id tidak valid.", 400);
  }

  if (normalizedStatus !== "cancel") {
    throw createRuangOtpError("Status update yang didukung hanya cancel.", 400);
  }

  let payload;
  try {
    payload = await ruangOtpGet("/orders/cancel", {
      order_id: normalizedOrderId
    });
  } catch (error) {
    if (!shouldRetryCancelWithSetStatus(error)) {
      throw error;
    }

    payload = await ruangOtpGet("/orders/set-status", {
      order_id: normalizedOrderId,
      status: "cancel"
    });
  }

  return {
    status: true,
    message: extractProviderMessage(payload, "Pesanan berhasil dibatalkan."),
    orderId: String(payload?.data?.order_id || normalizedOrderId),
    refundAmount: toPositiveInteger(payload?.data?.refund_amount),
    currentBalance: toPositiveInteger(payload?.data?.current_balance || payload?.data?.balance)
  };
}
