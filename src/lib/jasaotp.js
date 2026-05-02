import axios from "axios";
import { extractOtpCode } from "@/lib/oceansim";

const DEFAULT_JASAOTP_BASE_URL = "https://api.jasaotp.id/v2";
const DEFAULT_JASAOTP_TIMEOUT_MS = 8000;
const DEFAULT_PROVIDER_CACHE_TTL_MS = 30_000;
const providerCache = new Map();

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function cloneValue(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
}

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function toNonNegativeInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount >= 0 ? amount : -1;
}

function readFirstText(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number" || typeof value === "bigint") {
      const normalized = String(value).trim();
      if (normalized) {
        return normalized;
      }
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
      typeof payload?.error === "string" ? payload.error : ""
    ) || readFirstText(fallbackMessage)
  );
}

function createJasaOtpError(rawMessage, status = 400, payload = null) {
  const message = String(rawMessage || "Request ke provider JasaOTP gagal.");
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
  error.source = "jasaotp";
  return error;
}

function getJasaOtpBaseUrl() {
  return String(process.env.JASAOTP_BASE_URL || DEFAULT_JASAOTP_BASE_URL).trim().replace(/\/+$/, "");
}

function getJasaOtpApiKey() {
  const apiKey = String(process.env.JASAOTP_API_KEY || "").trim();
  if (!apiKey) {
    throw createJasaOtpError("JASAOTP_API_KEY belum diisi di .env", 500);
  }
  return apiKey;
}

function getJasaOtpTimeoutMs() {
  const value = Math.floor(Number(process.env.JASAOTP_TIMEOUT_MS));
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_JASAOTP_TIMEOUT_MS;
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

function assertSuccessfulPayload(payload, fallbackMessage = "Provider JasaOTP mengembalikan response gagal.") {
  const code = Number(payload?.code || 0);
  if (payload?.success === false || code >= 400) {
    throw createJasaOtpError(extractProviderMessage(payload, fallbackMessage), 400, payload);
  }
}

async function jasaOtpGet(path, params = {}, options = {}) {
  const baseUrl = getJasaOtpBaseUrl();
  const url = `${baseUrl}${path}`;
  const allowBusinessFailure = Boolean(options.allowBusinessFailure);

  try {
    const response = await axios.get(url, {
      params,
      headers: {
        Accept: "application/json"
      },
      timeout: getJasaOtpTimeoutMs()
    });

    const payload = response?.data;
    if (!allowBusinessFailure) {
      assertSuccessfulPayload(payload);
    }

    return payload;
  } catch (error) {
    const status = error?.response?.status || error?.status || 502;
    const payload = error?.response?.data || error?.payload || null;
    const message = extractProviderMessage(payload, error?.message || "Gagal menghubungi provider JasaOTP.");
    throw createJasaOtpError(message, status, payload);
  }
}

function normalizeCountries(payload) {
  const data = Array.isArray(payload?.data) ? payload.data : [];

  return data
    .map((item) => {
      const numberId = toPositiveInteger(item?.id_negara);
      const name = String(item?.nama_negara || "").trim();

      return {
        id: numberId,
        numberId,
        name,
        prefix: "",
        stockTotal: 0,
        pricelist: []
      };
    })
    .filter((item) => item.numberId >= 0 && item.name);
}

function normalizeProviders(payload, countryId) {
  const key = String(countryId || "");
  const dataByCountry = payload?.data && typeof payload.data === "object" ? payload.data : {};
  const list = Array.isArray(dataByCountry?.[key]) ? dataByCountry[key] : [];
  const normalized = list
    .map((item) => {
      const operatorId =
        typeof item === "object" && item !== null
          ? String(item?.operator ?? item?.operator_id ?? item?.operatorId ?? item?.id ?? item?.name ?? "")
              .trim()
              .toLowerCase()
          : String(item || "").trim().toLowerCase();
      return {
        id: operatorId,
        operatorId,
        name: operatorId,
        image: ""
      };
    })
    .filter((item) => item.operatorId);

  if (!normalized.some((item) => item.operatorId === "any")) {
    normalized.unshift({
      id: "any",
      operatorId: "any",
      name: "any",
      image: ""
    });
  }

  return normalized;
}

function normalizeServices(payload, countryId) {
  const countryKey = String(countryId || "");
  const root = payload?.data && typeof payload.data === "object" ? payload.data : payload;
  const countryServices = root && typeof root === "object" ? root[countryKey] : null;
  const entries = countryServices && typeof countryServices === "object" ? Object.entries(countryServices) : [];

  return entries
    .map(([serviceId, raw]) => ({
      serviceId: String(serviceId || "").trim(),
      serviceName: String(raw?.layanan || serviceId || "").trim(),
      category: "jasaotp",
      isActive: toPositiveInteger(raw?.stok) > 0,
      price: toPositiveInteger(raw?.harga),
      stock: toPositiveInteger(raw?.stok)
    }))
    .filter((item) => item.serviceId && item.serviceName);
}

export async function getJasaOtpCountries() {
  const cacheKey = "jasaotp:countries";
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await jasaOtpGet("/negara.php");
  assertSuccessfulPayload(payload, "Gagal mengambil daftar negara dari JasaOTP.");
  const countries = normalizeCountries(payload);
  writeProviderCache(cacheKey, countries);
  return countries;
}

export async function getJasaOtpProviders(countryId) {
  const normalizedCountryId = toNonNegativeInteger(countryId);
  if (normalizedCountryId < 0) {
    throw createJasaOtpError("Negara tidak valid.", 400);
  }

  const cacheKey = `jasaotp:operators:${normalizedCountryId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await jasaOtpGet("/operator.php", {
    negara: normalizedCountryId
  });
  assertSuccessfulPayload(payload, "Gagal mengambil daftar operator dari JasaOTP.");
  const operators = normalizeProviders(payload, normalizedCountryId);
  writeProviderCache(cacheKey, operators);
  return operators;
}

export async function getJasaOtpServices(countryId) {
  const normalizedCountryId = toNonNegativeInteger(countryId);
  if (normalizedCountryId < 0) {
    throw createJasaOtpError("Negara tidak valid.", 400);
  }

  const cacheKey = `jasaotp:services:${normalizedCountryId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await jasaOtpGet("/layanan.php", {
    negara: normalizedCountryId
  });
  const services = normalizeServices(payload, normalizedCountryId);
  writeProviderCache(cacheKey, services);
  return services;
}

export async function createJasaOtpOrder({ countryId, serviceId, operatorId }) {
  const normalizedCountryId = toNonNegativeInteger(countryId);
  const normalizedServiceId = String(serviceId || "").trim().toLowerCase();
  const normalizedOperatorIdInput = String(operatorId || "").trim().toLowerCase();
  const normalizedOperatorId = normalizedOperatorIdInput || "any";

  if (normalizedCountryId < 0) {
    throw createJasaOtpError("Negara tidak valid.", 400);
  }

  if (!normalizedServiceId) {
    throw createJasaOtpError("Layanan tidak valid.", 400);
  }

  const payload = await jasaOtpGet("/order.php", {
    api_key: getJasaOtpApiKey(),
    negara: normalizedCountryId,
    layanan: normalizedServiceId,
    operator: normalizedOperatorId
  });
  assertSuccessfulPayload(payload, "Gagal membuat order ke JasaOTP.");

  const order =
    payload?.data && typeof payload.data === "object"
      ? payload.data
      : payload && typeof payload === "object"
        ? payload
        : {};
  const orderId = readFirstText(
    order?.order_id,
    order?.orderId,
    order?.id,
    payload?.order_id,
    payload?.orderId,
    payload?.id
  );
  const number = readFirstText(
    order?.number,
    order?.phone_number,
    order?.phone,
    payload?.number,
    payload?.phone_number,
    payload?.phone
  );
  if (!orderId || !number) {
    throw createJasaOtpError("Response order JasaOTP tidak lengkap.", 502, payload);
  }

  return {
    orderId,
    number,
    status: "waiting",
    sms: "",
    otpCode: "",
    price: 0
  };
}

export async function getJasaOtpOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createJasaOtpError("Order id tidak valid.", 400);
  }

  const payload = await jasaOtpGet(
    "/sms.php",
    {
      api_key: getJasaOtpApiKey(),
      id: normalizedOrderId
    },
    { allowBusinessFailure: true }
  );

  if (payload?.success === false) {
    const normalizedMessage = normalizeText(payload?.message);
    const isLikelyWaitingState =
      normalizedMessage.includes("otp") ||
      normalizedMessage.includes("belum") ||
      normalizedMessage.includes("menunggu") ||
      normalizedMessage.includes("wait");

    if (!isLikelyWaitingState) {
      const errorMessage = extractProviderMessage(payload, "");
      const isNotFound = 
        errorMessage.includes("tidak ditemukan") || 
        errorMessage.includes("tidak ada") || 
        errorMessage.includes("not found") ||
        errorMessage.includes("invalid id");

      if (isNotFound) {
        console.warn(`[JasaOTP] Order ${normalizedOrderId} not found on provider. Treating as canceled.`);
        return {
          orderId: normalizedOrderId,
          status: "canceled",
          sms: "Pesanan dihapus provider.",
          otpCode: ""
        };
      }

      throw createJasaOtpError(errorMessage || "Gagal mengecek status OTP JasaOTP.", 400, payload);
    }
  }

  const rawOtp = readFirstText(
    payload?.data?.otp,
    payload?.data?.otpCode,
    payload?.data?.otp_code,
    payload?.otpCode,
    payload?.otp_code
  );
  const rawSms = readFirstText(payload?.sms, payload?.data?.sms, payload?.message);
  const normalizedRawOtp = normalizeText(rawOtp);
  const normalizedRawSms = normalizeText(rawSms);
  const isWaitingText =
    normalizedRawOtp.includes("menunggu") ||
    normalizedRawOtp.includes("waiting") ||
    normalizedRawOtp.includes("pending") ||
    normalizedRawOtp.includes("belum") ||
    normalizedRawSms.includes("menunggu") ||
    normalizedRawSms.includes("waiting") ||
    normalizedRawSms.includes("pending") ||
    normalizedRawSms.includes("belum");

  const otpFromRaw = extractOtpCode(rawOtp);
  const otpFromSms = extractOtpCode(rawSms);
  const otp = isWaitingText ? "" : otpFromRaw || otpFromSms;
  const sms = otp ? `Kode OTP: ${otp}` : (isWaitingText ? "Kode OTP: Menunggu" : "");

  return {
    orderId: normalizedOrderId,
    status: otp ? "received" : "waiting",
    sms,
    otpCode: otp
  };
}

export async function setJasaOtpOrderStatus(orderId, status) {
  const normalizedOrderId = String(orderId || "").trim();
  const normalizedStatus = normalizeText(status);

  if (!normalizedOrderId) {
    throw createJasaOtpError("Order id tidak valid.", 400);
  }

  if (normalizedStatus !== "cancel") {
    throw createJasaOtpError("Status update yang didukung hanya cancel.", 400);
  }

  const payload = await jasaOtpGet("/cancel.php", {
    api_key: getJasaOtpApiKey(),
    id: normalizedOrderId
  });
  assertSuccessfulPayload(payload, "Gagal membatalkan order ke JasaOTP.");

  return {
    status: true,
    message: extractProviderMessage(payload, "Pesanan berhasil dibatalkan."),
    orderId: String(payload?.data?.order_id || normalizedOrderId),
    refundAmount: toPositiveInteger(payload?.data?.refunded_amount)
  };
}
