import axios from "axios";
import chalk from "chalk";
import { getProxyImageUrl } from "@/lib/image-proxy";
import { hasWaitingOtpText, extractOtpCodeFromMessage } from "@/lib/purchase-status";

const TAG = chalk.bgMagenta.black.bold(" RumahOTP ");
const DEFAULT_RUMAHOTP_BASE_URL = "https://www.rumahotp.io/api/v2";
const DEFAULT_RUMAHOTP_STATUS_BASE_URL = "https://www.rumahotp.io/api/v1";
const DEFAULT_RUMAHOTP_TIMEOUT_MS = 120000;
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

function createRumahOtpError(rawMessage, status = 400, payload = null) {
  const normalizedMessage = normalizeText(rawMessage);
  const message =
    normalizedMessage.includes("api key") ||
      normalizedMessage.includes("x-apikey") ||
      normalizedMessage.includes("unauthorized")
      ? "Konfigurasi RUMAHOTP_API_KEY tidak valid atau belum aktif."
      : String(rawMessage || "Request ke provider RumahOTP gagal.");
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
  error.source = "rumahotp";
  return error;
}

function getRumahOtpBaseUrl() {
  return String(process.env.RUMAHOTP_BASE_URL || DEFAULT_RUMAHOTP_BASE_URL).trim().replace(/\/+$/, "");
}

function getRumahOtpStatusBaseUrl() {
  return String(
    process.env.RUMAHOTP_STATUS_BASE_URL || process.env.RUMAHOTP_V1_BASE_URL || DEFAULT_RUMAHOTP_STATUS_BASE_URL
  )
    .trim()
    .replace(/\/+$/, "");
}

function getRumahOtpApiKey() {
  const apiKey = String(process.env.RUMAHOTP_API_KEY || "").trim();
  if (!apiKey) {
    throw createRumahOtpError("RUMAHOTP_API_KEY belum diisi di .env", 500);
  }
  return apiKey;
}

function getRumahOtpTimeoutMs() {
  const configured = Math.floor(Number(process.env.RUMAHOTP_TIMEOUT_MS));
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_RUMAHOTP_TIMEOUT_MS;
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

function assertSuccessfulPayload(payload, fallbackMessage = "Provider RumahOTP mengembalikan response gagal.") {
  if (payload?.success !== true) {
    throw createRumahOtpError(extractProviderMessage(payload, fallbackMessage), 400, payload);
  }
}

async function rumahOtpGet(path, params = {}, options = {}) {
  const baseUrl =
    String(options?.baseUrl || (options?.version === "v1" ? getRumahOtpStatusBaseUrl() : getRumahOtpBaseUrl()))
      .trim()
      .replace(/\/+$/, "");
  const url = new URL(`${baseUrl}${path}`);

  Object.entries(params || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }
    url.searchParams.set(key, String(value));
  });

  console.log(
    TAG,
    chalk.cyan("GET"),
    chalk.white(url.toString()),
    chalk.gray(JSON.stringify(params))
  );

  try {
    const response = await axios({
      method: "GET",
      url: url.toString(),
      headers: {
        Accept: "application/json",
        "x-apikey": getRumahOtpApiKey(),
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      },
      timeout: getRumahOtpTimeoutMs()
    });

    const payload = response?.data;

    console.log(
      TAG,
      chalk.green("✔ Response"),
      chalk.white(path),
      chalk.gray(`status=${response?.status}`)
    );

    assertSuccessfulPayload(payload);
    return payload;
  } catch (error) {
    const status = error?.response?.status || error?.status || (error?.code === "ECONNABORTED" ? 504 : 502);
    const payload = error?.response?.data || error?.payload || null;
    const message = extractProviderMessage(payload, error?.message || "Gagal menghubungi provider RumahOTP.");

    console.error(
      TAG,
      chalk.red(`✘ HTTP/Business Error [${status}]`),
      chalk.yellow(message)
    );

    throw createRumahOtpError(message, status, payload);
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
      category: "RumahOTP",
      isActive: true,
      image: getProxyImageUrl(item?.service_img)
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
      providerId: toPositiveInteger(item?.provider_id),
      serverId: toPositiveInteger(item?.server_id),
      stock: Math.max(0, Math.floor(Number(item?.stock) || 0)),
      rate: Number(item?.rate) || 0,
      price: toPositiveInteger(item?.price),
      priceFormat: String(item?.price_format || "").trim(),
      available: item?.available !== false && item?.available !== 0 && item?.available !== "0"
    }))
    .filter((item) => item.providerId > 0 && item.available && item.stock > 0)
    .sort((a, b) => {
      if (a.price !== b.price) {
        return a.price - b.price;
      }
      return b.stock - a.stock;
    });

  return normalized;
}

function normalizeCountries(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => {
      const numberId = toPositiveInteger(item?.number_id);
      const pricelist = normalizePricelist(item?.pricelist);

      return {
        id: numberId,
        numberId,
        name: String(item?.name || "").trim(),
        prefix: String(item?.prefix || "").trim(),
        stockTotal: Math.max(0, Math.floor(Number(item?.stock_total) || 0)),
        pricelist,
        image: getProxyImageUrl(item?.img),
        isoCode: String(item?.iso_code || "").trim().toLowerCase(),
        rate: Number(item?.rate ?? 0)
      };
    })
    .filter((item) => item.numberId > 0 && item.name && item.pricelist.length > 0 && item.stockTotal > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeProviders(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => {
      const operatorId = String(item?.id ?? "").trim();
      const name = String(item?.name ?? operatorId).trim();

      return {
        id: operatorId || normalizeText(name),
        operatorId: operatorId || normalizeText(name),
        name: name || operatorId,
        image: getProxyImageUrl(item?.image)
      };
    })
    .filter((item) => item.operatorId);
}

function normalizeOrderStatus(rawStatus) {
  const normalized = normalizeText(rawStatus);

  if (
    normalized === "active" ||
    normalized === "pending" ||
    normalized === "waiting" ||
    normalized === "processing" ||
    normalized === "expiring" ||
    normalized === "available"
  ) {
    return "waiting";
  }

  if (normalized === "received") {
    return "received";
  }

  if (normalized === "completed" || normalized === "finish" || normalized === "done" || normalized === "success") {
    return "completed";
  }

  if (normalized === "canceled" || normalized === "cancelled" || normalized === "cancel") {
    return "canceled";
  }

  if (normalized === "failed" || normalized === "expired" || normalized === "timeout") {
    return "failed";
  }

  return "waiting";
}

export async function getRumahOtpServices() {
  const cacheKey = "rumahotp:services";
  const cached = readProviderCache(cacheKey);
  if (cached) {
    console.log(TAG, chalk.magenta("[CACHE HIT]"), chalk.gray(cacheKey));
    return cached;
  }
  console.log(TAG, chalk.yellow("[CACHE MISS]"), chalk.gray(cacheKey));

  const payload = await rumahOtpGet("/services");
  const services = normalizeServices(payload?.data);
  console.log(TAG, chalk.green(`✔ Services loaded: ${services.length}`));
  writeProviderCache(cacheKey, services);
  return services;
}

export async function getRumahOtpCountries(serviceId) {
  const normalizedServiceId = String(serviceId || "").trim().toLowerCase();
  if (!normalizedServiceId) {
    throw createRumahOtpError("Service id wajib diisi.", 400);
  }

  const cacheKey = `rumahotp:countries:${normalizedServiceId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    console.log(TAG, chalk.magenta("[CACHE HIT]"), chalk.gray(cacheKey));
    return cached;
  }
  console.log(TAG, chalk.yellow("[CACHE MISS]"), chalk.gray(cacheKey));

  const payload = await rumahOtpGet("/countries", {
    service_id: normalizedServiceId
  });
  const countries = normalizeCountries(payload?.data);
  console.log(TAG, chalk.green(`✔ Countries loaded: ${countries.length}`), chalk.gray(`serviceId=${normalizedServiceId}`));
  writeProviderCache(cacheKey, countries);
  return countries;
}

export async function getRumahOtpProviders(countryName, providerId) {
  const normalizedCountry = String(countryName || "").trim();
  const normalizedProviderId = toPositiveInteger(providerId);

  if (!normalizedCountry) {
    throw createRumahOtpError("Nama negara wajib diisi.", 400);
  }

  if (!normalizedProviderId) {
    throw createRumahOtpError("Provider id wajib diisi.", 400);
  }

  const cacheKey = `rumahotp:operators:${normalizeText(normalizedCountry)}:${normalizedProviderId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    console.log(TAG, chalk.magenta("[CACHE HIT]"), chalk.gray(cacheKey));
    return cached;
  }
  console.log(TAG, chalk.yellow("[CACHE MISS]"), chalk.gray(cacheKey));

  const payload = await rumahOtpGet("/operators", {
    country: normalizedCountry,
    provider_id: normalizedProviderId
  });
  const providers = normalizeProviders(payload?.data);
  console.log(TAG, chalk.green(`✔ Providers loaded: ${providers.length}`), chalk.gray(`country=${normalizedCountry} providerId=${normalizedProviderId}`));
  writeProviderCache(cacheKey, providers);
  return providers;
}

export async function createRumahOtpOrder({ numberId, providerId, operatorId }) {
  const normalizedNumberId = toPositiveInteger(numberId);
  const normalizedProviderId = toPositiveInteger(providerId);
  const normalizedOperatorId = String(operatorId || "").trim();

  console.log(
    TAG,
    chalk.blue("➕ Create Order"),
    chalk.white(`numberId=${normalizedNumberId} providerId=${normalizedProviderId} operatorId=${normalizedOperatorId}`)
  );

  if (!normalizedNumberId) {
    throw createRumahOtpError("Number id tidak valid.", 400);
  }

  if (!normalizedProviderId) {
    throw createRumahOtpError("Provider id tidak valid.", 400);
  }

  if (!normalizedOperatorId) {
    throw createRumahOtpError("Operator wajib dipilih.", 400);
  }

  const payload = await rumahOtpGet("/orders", {
    number_id: normalizedNumberId,
    provider_id: normalizedProviderId,
    operator_id: normalizedOperatorId
  });

  const order = payload?.data;
  const orderId = readFirstText(order?.order_id, order?.id);
  const number = readFirstText(order?.phone_number, order?.number, order?.phone);
  const initialStatus = normalizeOrderStatus(order?.status);
  if (!orderId || !number) {
    console.error(
      TAG,
      chalk.red("✘ Order incomplete"),
      chalk.yellow(payload?.message || "-")
    );
    throw createRumahOtpError("Response order RumahOTP tidak lengkap.", 502, payload);
  }

  console.log(
    TAG,
    chalk.green("✔ Order Created"),
    chalk.white(`orderId=${orderId}`),
    chalk.cyan(`number=${number}`),
    chalk.gray(`price=${order?.price}`)
  );

  return {
    orderId,
    number,
    status: initialStatus === "completed" ? "waiting" : initialStatus,
    sms: "",
    otpCode: "",
    price: toPositiveInteger(order?.price),
    rate: Number(order?.rate ?? 0),
    serverId: toPositiveInteger(order?.server_id)
  };
}

export async function getRumahOtpOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createRumahOtpError("Order id tidak valid.", 400);
  }

  console.log(TAG, chalk.blue("🔍 Check Status"), chalk.white(`orderId=${normalizedOrderId}`));

  const payload = await rumahOtpGet(
    "/orders/get_status",
    {
      order_id: normalizedOrderId
    },
    { version: "v1" }
  );

  const data = payload?.data;
  const resolvedOrderId = String(data?.order_id || normalizedOrderId).trim();
  if (!resolvedOrderId) {
    console.error(
      TAG,
      chalk.red("✘ Status check incomplete"),
      chalk.yellow(payload?.message || "-")
    );
    throw createRumahOtpError("Response status RumahOTP tidak lengkap.", 502, payload);
  }

  const number = String(data?.phone_number || data?.number || "").trim();
  const providerStatus = normalizeOrderStatus(data?.status);
  
  // RumahOTP v1 documentation specifies otp_code and otp_msg
  let rawOtp = String(data?.otp_code || data?.otpCode || data?.code || "").trim();
  const rawSms = String(data?.otp_msg || data?.sms || data?.message || payload?.message || "").trim();
  
  if (rawOtp === "-" || rawOtp === "null" || rawOtp === "undefined") {
    rawOtp = "";
  }
  
  const otpCode = (hasWaitingOtpText(rawOtp) ? "" : rawOtp) || (hasWaitingOtpText(rawSms) ? "" : extractOtpCodeFromMessage(rawSms));
  const status = (otpCode && providerStatus === "waiting") ? "received" : providerStatus;
  
  const sms = (rawSms && !hasWaitingOtpText(rawSms) && rawSms !== "-" && !rawSms.includes("Silahkan copy")) 
    ? rawSms 
    : (otpCode ? `Kode OTP: ${otpCode}` : (status === "waiting" ? "Silahkan copy dan daftarkan number! Menunggu OTP..." : ""));

  if (otpCode) {
    console.log(
      TAG,
      chalk.green("✔ OTP Received"),
      chalk.white(`orderId=${resolvedOrderId}`),
      chalk.cyan(`otp=${otpCode}`)
    );
  } else if (status === "waiting") {
    console.log(TAG, chalk.yellow("⏳ Waiting OTP"), chalk.gray(`orderId=${resolvedOrderId}`));
  } else {
    console.log(
      TAG,
      chalk.cyan("ℹ Status updated"),
      chalk.white(`orderId=${resolvedOrderId}`),
      chalk.gray(`status=${status}`)
    );
  }

  return {
    orderId: resolvedOrderId,
    number,
    status,
    sms,
    otpCode
  };
}

export async function setRumahOtpOrderStatus(orderId, status) {
  const normalizedOrderId = String(orderId || "").trim();
  const normalizedStatus = normalizeText(status);

  console.log(
    TAG,
    chalk.blue("🚫 Set Order Status"),
    chalk.white(`orderId=${normalizedOrderId}`),
    chalk.gray(`targetStatus=${status}`)
  );

  if (!normalizedOrderId) {
    throw createRumahOtpError("Order id tidak valid.", 400);
  }

  let providerStatus = normalizedStatus;
  if (providerStatus === "completed" || providerStatus === "complete" || providerStatus === "finish") {
    providerStatus = "done";
  }
  if (providerStatus === "retry") {
    providerStatus = "resend";
  }

  if (!["cancel", "done", "resend"].includes(providerStatus)) {
    console.error(TAG, chalk.red("✘ Invalid providerStatus"), chalk.yellow(providerStatus));
    throw createRumahOtpError("Status update RumahOTP hanya mendukung cancel, done, atau resend.", 400);
  }

  const payload = await rumahOtpGet(
    "/orders/set_status",
    {
      order_id: normalizedOrderId,
      status: providerStatus
    },
    { version: "v1" }
  );

  const returnedOrderId = String(payload?.data?.order_id || normalizedOrderId).trim();
  const finalStatus = normalizeOrderStatus(payload?.data?.status || providerStatus);

  console.log(
    TAG,
    chalk.green("✔ Order Status Updated"),
    chalk.white(`orderId=${returnedOrderId}`),
    chalk.cyan(`status=${finalStatus}`)
  );

  return {
    status: true,
    message: extractProviderMessage(payload, "Status order RumahOTP berhasil diperbarui."),
    orderId: returnedOrderId,
    providerStatus: finalStatus
  };
}
