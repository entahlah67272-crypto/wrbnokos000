import axios from "axios";
import chalk from "chalk";
import { extractOtpCode } from "@/lib/oceansim";

const DEFAULT_RUANGOTP_INDO_BASE_URL = "https://api.ruangotp.site/api/v2";
const DEFAULT_RUANGOTP_INDO_TIMEOUT_MS = 12000;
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

function toNonNegativeInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount >= 0 ? amount : -1;
}

function cloneValue(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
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

function createRuangOtpIndoError(rawMessage, status = 400, payload = null) {
  const normalizedMessage = normalizeText(rawMessage);
  let message = String(rawMessage || "Request ke provider RuangOTP Indonesia gagal.");

  if (normalizedMessage.includes("x-user-id") || normalizedMessage.includes("user id")) {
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
  error.source = "ruangotpindo";
  return error;
}

function getRuangOtpIndoBaseUrl() {
  return String(
    process.env.RUANGOTP_INDO_BASE_URL || process.env.RUANGOTP_V2_BASE_URL || DEFAULT_RUANGOTP_INDO_BASE_URL
  )
    .trim()
    .replace(/\/+$/, "");
}

function getRuangOtpUserId() {
  const userId = String(process.env.RUANGOTP_USER_ID || "").trim();
  if (!userId) {
    throw createRuangOtpIndoError("RUANGOTP_USER_ID belum diisi di .env", 500);
  }
  return userId;
}

function getRuangOtpIndoTimeoutMs() {
  const configured = Math.floor(Number(process.env.RUANGOTP_TIMEOUT_MS));
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_RUANGOTP_INDO_TIMEOUT_MS;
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

function assertSuccessfulPayload(payload, fallbackMessage = "Provider RuangOTP Indonesia mengembalikan response gagal.") {
  if (payload?.success !== true) {
    throw createRuangOtpIndoError(extractProviderMessage(payload, fallbackMessage), 400, payload);
  }
}

async function ruangOtpIndoGet(path, params = {}) {
  const url = `${getRuangOtpIndoBaseUrl()}${path}`;
  console.log(chalk.blue(`[Server 4] GET Request: ${url}`), chalk.cyan(JSON.stringify(params)));

  try {
    const response = await axios.get(url, {
      params,
      headers: {
        Accept: "application/json",
        "x-user-id": getRuangOtpUserId()
      },
      timeout: getRuangOtpIndoTimeoutMs()
    });

    const payload = response?.data;
    console.log(chalk.green(`[Server 4] Response SUCCESS: ${path}`));
    assertSuccessfulPayload(payload);
    return payload;
  } catch (error) {
    const status = error?.response?.status || error?.status || 502;
    const payload = error?.response?.data || error?.payload || null;
    const message = extractProviderMessage(payload, error?.message || "Gagal menghubungi provider RuangOTP Indonesia.");
    console.log(chalk.red(`[Server 4] Response ERROR: ${path} | Status: ${status} | Message: ${message}`));
    throw createRuangOtpIndoError(message, status, payload);
  }
}

function normalizeServices(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => ({
      serviceId: String(item?.service_code ?? "").trim().toLowerCase(),
      serviceName: String(item?.service_name ?? "").trim(),
      category: "RuangOTP Indonesia",
      isActive: true
    }))
    .filter((item) => item.serviceId && item.serviceName)
    .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
}

function normalizePricelist(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  const normalized = list
    .map((item) => ({
      serverName: String(item?.server_name ?? "").trim(),
      productCode: String(item?.product_code ?? "").trim(),
      price: toPositiveInteger(item?.price),
      stock: Math.max(0, Math.floor(Number(item?.stock) || 0))
    }))
    .filter((item) => item.productCode);

  const serverFourEntries = normalized.filter((item) => normalizeText(item.serverName) === "server 4");
  const picked = serverFourEntries.length ? serverFourEntries : normalized;
  return picked.sort((a, b) => a.price - b.price);
}

function isIndonesiaCountry(country) {
  const normalizedName = normalizeText(country?.name);
  return Number(country?.numberId) === 6 || normalizedName === "indonesia" || normalizedName.includes("indonesia");
}

function preferIndonesiaCountries(countries) {
  const indonesiaOnly = countries.filter((item) => isIndonesiaCountry(item));
  return indonesiaOnly.length ? indonesiaOnly : countries;
}

function normalizeCountries(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  const countries = list
    .map((item) => {
      const numberId = toNonNegativeInteger(item?.country_id);
      const name = String(item?.country_name ?? "").trim();
      const pricelist = normalizePricelist(item?.pricelist);
      const stockTotal = pricelist.reduce((total, entry) => total + Math.max(0, entry.stock), 0);

      return {
        id: numberId,
        numberId,
        name,
        prefix: numberId === 6 ? "+62" : "",
        stockTotal,
        pricelist
      };
    })
    .filter((item) => item.numberId >= 0 && item.name && item.pricelist.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  return preferIndonesiaCountries(countries);
}

function normalizeProviders(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  const providers = list
    .map((item) => {
      const operatorId = String(item?.operator_code ?? "").trim().toLowerCase();
      const name = String(item?.operator_name ?? operatorId).trim();

      return {
        id: operatorId,
        operatorId,
        name: name || operatorId,
        image: ""
      };
    })
    .filter((item) => item.operatorId);

  if (!providers.some((item) => item.operatorId === "any")) {
    providers.unshift({
      id: "any",
      operatorId: "any",
      name: "AUTOMATIC",
      image: ""
    });
  }

  return providers;
}

function normalizeOrderStatus(rawStatus) {
  const normalized = normalizeText(rawStatus);

  if (normalized === "active") {
    return "active";
  }

  if (normalized === "completed" || normalized === "success" || normalized === "received") {
    return "completed";
  }

  if (normalized === "cancelled" || normalized === "canceled" || normalized === "cancel") {
    return "canceled";
  }

  if (normalized === "failed" || normalized === "expired" || normalized === "timeout") {
    return "failed";
  }

  if (normalized === "waiting" || normalized === "pending" || normalized === "processing") {
    return "waiting";
  }

  return "waiting";
}

export async function getRuangOtpIndoServices() {
  const cacheKey = "ruangotpindo:services";
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await ruangOtpIndoGet("/services/list");
  const services = normalizeServices(payload?.data);
  writeProviderCache(cacheKey, services);
  return services;
}

export async function getRuangOtpIndoCountries(serviceId) {
  const normalizedServiceId = String(serviceId || "").trim().toLowerCase();
  if (!normalizedServiceId) {
    throw createRuangOtpIndoError("Service id wajib diisi.", 400);
  }

  const cacheKey = `ruangotpindo:countries:${normalizedServiceId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await ruangOtpIndoGet("/countries/list", {
    service_id: normalizedServiceId
  });
  const countries = normalizeCountries(payload?.data);
  writeProviderCache(cacheKey, countries);
  return countries;
}

export async function getRuangOtpIndoProviders(countryId) {
  const normalizedCountryId = toNonNegativeInteger(countryId);
  if (normalizedCountryId < 0) {
    throw createRuangOtpIndoError("Negara tidak valid.", 400);
  }

  const cacheKey = `ruangotpindo:providers:${normalizedCountryId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  const payload = await ruangOtpIndoGet("/operators/list", {
    country_id: normalizedCountryId
  });
  const providers = normalizeProviders(payload?.data);
  writeProviderCache(cacheKey, providers);
  return providers;
}

export async function createRuangOtpIndoOrder({ productCode, operatorId, expectedPrice }) {
  const normalizedProductCode = String(productCode || "").trim();
  const normalizedOperatorId = String(operatorId || "").trim().toLowerCase();
  const normalizedExpectedPrice = toPositiveInteger(expectedPrice);

  console.log(chalk.yellow(`[Server 4] Creating Order - Product: ${normalizedProductCode}, Operator: ${normalizedOperatorId}, ExpectedPrice: ${normalizedExpectedPrice}`));

  if (!normalizedProductCode) {
    throw createRuangOtpIndoError("Product code tidak valid.", 400);
  }

  if (!normalizedOperatorId) {
    throw createRuangOtpIndoError("Operator wajib dipilih.", 400);
  }

  const params = {
    product_code: normalizedProductCode,
    operator_id: normalizedOperatorId
  };
  if (normalizedExpectedPrice) {
    params.expected_price = normalizedExpectedPrice;
  }

  let payload;
  try {
    payload = await ruangOtpIndoGet("/orders/buy", params);
  } catch (error) {
    const retryWithoutExpectedPrice =
      normalizedExpectedPrice > 0 && normalizeText(error?.message).includes("expected_price");
    if (!retryWithoutExpectedPrice) {
      throw error;
    }

    payload = await ruangOtpIndoGet("/orders/buy", {
      product_code: normalizedProductCode,
      operator_id: normalizedOperatorId
    });
  }

  const order = payload?.data;
  const orderId = String(order?.invoice_id ?? "").trim();
  const number = String(order?.number ?? "").trim();
  if (!orderId || !number) {
    throw createRuangOtpIndoError("Response order RuangOTP Indonesia tidak lengkap.", 502, payload);
  }

  console.log(chalk.green(`[Server 4] Order Created - ID: ${orderId}, Number: ${number}, Price: ${order?.price}`));

  return {
    orderId,
    number,
    status: "waiting",
    sms: "",
    otpCode: "",
    price: toPositiveInteger(order?.price),
    remainingBalance: toPositiveInteger(order?.balance),
    productCode: normalizedProductCode
  };
}

export async function getRuangOtpIndoOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createRuangOtpIndoError("Order id tidak valid.", 400);
  }

  console.log(chalk.yellow(`[Server 4] Checking Status - ID: ${normalizedOrderId}`));

  const payload = await ruangOtpIndoGet("/orders/check-status", {
    invoice_id: normalizedOrderId
  });
  const data = payload?.data;
  const resolvedOrderId = String(data?.invoice_id ?? normalizedOrderId).trim();
  if (!resolvedOrderId) {
    throw createRuangOtpIndoError("Response status RuangOTP Indonesia tidak lengkap.", 502, payload);
  }

  const rawStatus = normalizeOrderStatus(data?.status);
  const rawOtp = readFirstText(data?.otp);
  const normalizedRawOtp = normalizeText(rawOtp);
  const isWaitingOtp =
    !normalizedRawOtp ||
    normalizedRawOtp === "waiting" ||
    normalizedRawOtp === "active" ||
    normalizedRawOtp === "pending" ||
    normalizedRawOtp.includes("wait");
  const otpCode = isWaitingOtp ? "" : extractOtpCode(rawOtp) || rawOtp;
  const finalStatus = otpCode ? "received" : rawStatus;
  const sms = otpCode ? `Kode OTP: ${otpCode}` : finalStatus === "active" || finalStatus === "waiting" ? "Kode OTP: Menunggu" : "";

  console.log(chalk.cyan(`[Server 4] Status Check Result - ID: ${resolvedOrderId} | Status: ${finalStatus} | OTP: ${otpCode}`));

  return {
    orderId: resolvedOrderId,
    number: "",
    status: finalStatus,
    sms,
    otpCode
  };
}

export async function setRuangOtpIndoOrderStatus(orderId, status) {
  const normalizedOrderId = String(orderId || "").trim();
  const normalizedStatus = normalizeText(status);

  console.log(chalk.yellow(`[Server 4] Cancelling Order - ID: ${normalizedOrderId}`));

  if (!normalizedOrderId) {
    throw createRuangOtpIndoError("Order id tidak valid.", 400);
  }

  if (normalizedStatus !== "cancel") {
    throw createRuangOtpIndoError("Status update yang didukung hanya cancel.", 400);
  }

  const payload = await ruangOtpIndoGet("/orders/cancel", {
    invoice_id: normalizedOrderId
  });

  console.log(chalk.green(`[Server 4] Order Cancelled - ID: ${normalizedOrderId}`));

  return {
    status: true,
    message: extractProviderMessage(payload, "Pesanan berhasil dibatalkan."),
    orderId: String(payload?.data?.invoice_id || normalizedOrderId),
    refundAmount: toPositiveInteger(payload?.data?.refund),
    currentBalance: toPositiveInteger(payload?.data?.balance)
  };
}
