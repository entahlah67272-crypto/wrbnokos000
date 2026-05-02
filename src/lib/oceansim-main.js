import axios from "axios";

const DEFAULT_OCEANSIM_BASE_URL = "https://api.oceansim.net/main-server";
const DEFAULT_OCEANSIM_TIMEOUT_MS = 8000;
const DEFAULT_PROVIDER_CACHE_TTL_MS = 30_000;
const DEFAULT_STATUS_CACHE_TTL_MS = 4_000;
const providerCache = new Map();
const statusCache = new Map();

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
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

function toNonNegativeInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount >= 0 ? amount : -1;
}

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function toStockInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount >= 0 ? amount : 0;
}

function cloneValue(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
}

function createOceanMainError(rawMessage, status = 400, payload = null) {
  const normalizedMessage = normalizeText(rawMessage);
  const message =
    normalizedMessage.includes("belum login") ||
    normalizedMessage.includes("unauthorized") ||
    normalizedMessage.includes("invalid api") ||
    normalizedMessage.includes("api key")
      ? "Konfigurasi OCEANSIM_API_KEY tidak valid atau belum aktif."
      : String(rawMessage || "Request ke provider OceanSim gagal.");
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
  error.source = "oceansim";
  return error;
}

function getOceanMainBaseUrl() {
  return String(process.env.OCEANSIM_BASE_URL || DEFAULT_OCEANSIM_BASE_URL).trim().replace(/\/+$/, "");
}

function getOceanMainApiKey() {
  const apiKey = String(process.env.OCEANSIM_API_KEY || "").trim();
  if (!apiKey) {
    throw createOceanMainError("OCEANSIM_API_KEY belum diisi di .env", 500);
  }
  return apiKey;
}

function getOceanMainTimeoutMs() {
  const configured = Math.floor(Number(process.env.OCEANSIM_TIMEOUT_MS));
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_OCEANSIM_TIMEOUT_MS;
}

function getProviderCacheTtlMs() {
  const configured = Math.floor(Number(process.env.NOKOS_PROVIDER_CACHE_MS));
  if (Number.isFinite(configured) && configured >= 0) {
    return configured;
  }
  return DEFAULT_PROVIDER_CACHE_TTL_MS;
}

function getStatusCacheTtlMs() {
  const configured = Math.floor(Number(process.env.OCEANSIM_STATUS_CACHE_MS));
  if (Number.isFinite(configured) && configured >= 0) {
    return configured;
  }
  return DEFAULT_STATUS_CACHE_TTL_MS;
}

function readCache(cache, key, ttl) {
  if (!ttl) {
    return null;
  }

  const cached = cache.get(key);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }

  return cloneValue(cached.value);
}

function writeCache(cache, key, ttl, value) {
  if (!ttl) {
    return;
  }

  cache.set(key, {
    value: cloneValue(value),
    expiresAt: Date.now() + ttl
  });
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

function parseListPayload(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (Array.isArray(payload?.data)) {
    return payload.data;
  }

  return [];
}

function parseObjectPayload(payload) {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return payload;
  }

  return {};
}

async function oceanMainGet(path, params = {}) {
  const url = `${getOceanMainBaseUrl()}${path}`;

  try {
    const response = await axios.get(url, {
      params: {
        api_key: getOceanMainApiKey(),
        ...params
      },
      headers: {
        Accept: "application/json"
      },
      timeout: getOceanMainTimeoutMs()
    });

    const payload = response?.data;
    if (payload?.success === false || payload?.status === false) {
      throw createOceanMainError(extractProviderMessage(payload, "Provider OceanSim mengembalikan response gagal."), 400, payload);
    }

    return payload;
  } catch (error) {
    const status = error?.response?.status || error?.status || 502;
    const payload = error?.response?.data || error?.payload || null;
    const message = extractProviderMessage(payload, error?.message || "Gagal menghubungi provider OceanSim.");
    throw createOceanMainError(message, status, payload);
  }
}

function normalizeCountries(payload) {
  const list = parseListPayload(payload);

  return list
    .map((item) => {
      const numberId = toNonNegativeInteger(item?.id ?? item?.country_id ?? item?.countryId);
      const name = String(item?.name ?? item?.country_name ?? "").trim();

      return {
        id: numberId,
        numberId,
        name,
        prefix: "",
        stockTotal: 0,
        pricelist: []
      };
    })
    .filter((item) => item.numberId >= 0 && item.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeProviders(payload) {
  const list = Array.isArray(payload?.providers)
    ? payload.providers
    : Array.isArray(payload?.data?.providers)
      ? payload.data.providers
      : Array.isArray(payload?.data)
        ? payload.data
        : [];
  const normalized = list
    .map((item) => {
      const operatorId =
        typeof item === "object" && item !== null
          ? String(item?.provider ?? item?.provider_id ?? item?.providerId ?? item?.id ?? item?.name ?? "")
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
    .filter((item) => item.operatorId)
    .map((item) => ({
      id: item.operatorId,
      operatorId: item.operatorId,
      name: item.name,
      image: ""
    }));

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
  const asList = parseListPayload(payload);
  let list = asList;

  if (!list.length) {
    const rootObject = parseObjectPayload(payload?.data);
    const byCountry =
      rootObject && typeof rootObject === "object"
        ? rootObject[String(countryId)] || rootObject[countryId]
        : null;

    if (Array.isArray(byCountry)) {
      list = byCountry;
    } else if (byCountry && typeof byCountry === "object") {
      list = Object.entries(byCountry).map(([key, value]) => ({
        service_id: key,
        ...value
      }));
    }
  }

  return list
    .map((item) => {
      const serviceId = String(
        item?.service_id ?? item?.serviceId ?? item?.id ?? item?.kode_layanan ?? ""
      ).trim();
      const serviceName = String(
        item?.service_name ?? item?.serviceName ?? item?.layanan ?? item?.name ?? serviceId
      ).trim();

      return {
        serviceId,
        serviceName,
        category: "oceansim",
        isActive: toStockInteger(item?.stock ?? item?.stok) > 0,
        price: toPositiveInteger(item?.price ?? item?.harga),
        stock: toStockInteger(item?.stock ?? item?.stok)
      };
    })
    .filter((item) => item.serviceId && item.serviceName)
    .sort((a, b) => a.serviceName.localeCompare(b.serviceName));
}

function normalizeOrderStatus(rawStatus) {
  const normalized = normalizeText(rawStatus);

  if (normalized === "received" || normalized === "completed" || normalized === "done" || normalized === "success") {
    return "received";
  }

  if (normalized === "failed" || normalized === "expired" || normalized === "timeout") {
    return "failed";
  }

  if (normalized === "cancel" || normalized === "canceled" || normalized === "cancelled") {
    return "canceled";
  }

  if (normalized === "waiting" || normalized === "pending" || normalized === "active" || normalized === "processing") {
    return "waiting";
  }

  return "waiting";
}

function extractOtpCode(message) {
  const text = String(message || "").trim();
  if (!text) {
    return "";
  }

  const match = text.match(/\b(\d{4,8})\b/);
  return match?.[1] || "";
}

export async function getOceanMainCountries() {
  const cacheKey = "oceansim-main:countries";
  const ttl = getProviderCacheTtlMs();
  const cached = readCache(providerCache, cacheKey, ttl);
  if (cached) {
    return cached;
  }

  const payload = await oceanMainGet("/getCountry");
  const countries = normalizeCountries(payload);
  writeCache(providerCache, cacheKey, ttl, countries);
  return countries;
}

export async function getOceanMainProviders(countryId) {
  const normalizedCountryId = toNonNegativeInteger(countryId);
  if (normalizedCountryId < 0) {
    throw createOceanMainError("Negara tidak valid.", 400);
  }

  const cacheKey = `oceansim-main:providers:${normalizedCountryId}`;
  const ttl = getProviderCacheTtlMs();
  const cached = readCache(providerCache, cacheKey, ttl);
  if (cached) {
    return cached;
  }

  const payload = await oceanMainGet("/getProviders", {
    countryId: normalizedCountryId
  });
  const providers = normalizeProviders(payload);
  writeCache(providerCache, cacheKey, ttl, providers);
  return providers;
}

export async function getOceanMainServices(countryId) {
  const normalizedCountryId = toNonNegativeInteger(countryId);
  if (normalizedCountryId < 0) {
    throw createOceanMainError("Negara tidak valid.", 400);
  }

  const cacheKey = `oceansim-main:services:${normalizedCountryId}`;
  const ttl = getProviderCacheTtlMs();
  const cached = readCache(providerCache, cacheKey, ttl);
  if (cached) {
    return cached;
  }

  const payload = await oceanMainGet("/getServices", {
    countryId: normalizedCountryId
  });
  const services = normalizeServices(payload, normalizedCountryId);
  writeCache(providerCache, cacheKey, ttl, services);
  return services;
}

export async function createOceanMainOrder({ countryId, serviceId, operatorId }) {
  const normalizedCountryId = toNonNegativeInteger(countryId);
  const normalizedServiceId = String(serviceId || "").trim().toLowerCase();
  const normalizedOperatorIdInput = String(operatorId || "").trim().toLowerCase();
  const normalizedOperatorId = normalizedOperatorIdInput || "any";

  if (normalizedCountryId < 0) {
    throw createOceanMainError("Negara tidak valid.", 400);
  }

  if (!normalizedServiceId) {
    throw createOceanMainError("Layanan tidak valid.", 400);
  }

  const payload = await oceanMainGet("/getNumber", {
    countryId: normalizedCountryId,
    serviceId: normalizedServiceId,
    provider: normalizedOperatorId
  });

  const orderFromData = parseObjectPayload(payload?.data);
  const order = Object.keys(orderFromData).length ? orderFromData : parseObjectPayload(payload);
  const orderId = readFirstText(
    order?.orderId,
    order?.order_id,
    order?.id,
    payload?.orderId,
    payload?.order_id,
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
    throw createOceanMainError("Response order OceanSim tidak lengkap.", 502, payload);
  }

  return {
    orderId,
    number,
    status: normalizeOrderStatus(order?.status),
    sms: "",
    otpCode: "",
    price: 0
  };
}

export async function getOceanMainOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createOceanMainError("Order id tidak valid.", 400);
  }

  const cacheKey = `oceansim-main:status:${normalizedOrderId}`;
  const statusCacheTtl = getStatusCacheTtlMs();
  const cached = readCache(statusCache, cacheKey, statusCacheTtl);
  if (cached) {
    return cached;
  }

  const payload = await oceanMainGet("/getStatus", {
    orderId: normalizedOrderId
  });

  const dataFromPayload = parseObjectPayload(payload?.data);
  const data = Object.keys(dataFromPayload).length ? dataFromPayload : parseObjectPayload(payload);
  const resolvedOrderId = String(data?.orderId ?? data?.order_id ?? normalizedOrderId).trim();
  const number = String(data?.number ?? data?.phone_number ?? "").trim();
  const status = normalizeOrderStatus(data?.status);
  const rawSms = readFirstText(data?.sms, data?.message, payload?.message);
  const rawOtp = readFirstText(data?.otp, data?.otpCode, data?.otp_code, data?.code);
  const normalizedRawOtp = normalizeText(rawOtp);
  const normalizedRawSms = normalizeText(rawSms);
  const isWaitingText =
    normalizedRawOtp.includes("menunggu") ||
    normalizedRawOtp.includes("waiting") ||
    normalizedRawOtp.includes("pending") ||
    normalizedRawSms.includes("menunggu") ||
    normalizedRawSms.includes("waiting") ||
    normalizedRawSms.includes("pending");

  const otpCode = isWaitingText ? "" : extractOtpCode(rawOtp) || extractOtpCode(rawSms);
  const finalStatus = otpCode ? "received" : status;
  const sms = otpCode ? `Kode OTP: ${otpCode}` : finalStatus === "waiting" ? "Kode OTP: Menunggu" : rawSms;

  if (otpCode) {
    try {
      await setOceanMainOrderStatus(resolvedOrderId || normalizedOrderId, "finish");
    } catch (error) {
      console.warn("[OceanSimMain] Failed to auto-finish order after OTP received.", {
        orderId: resolvedOrderId || normalizedOrderId,
        error: error?.message || String(error)
      });
    }
  }

  const result = {
    orderId: resolvedOrderId,
    number,
    status: finalStatus,
    sms,
    otpCode
  };

  writeCache(statusCache, cacheKey, statusCacheTtl, result);
  return result;
}

export async function setOceanMainOrderStatus(orderId, status) {
  const normalizedOrderId = String(orderId || "").trim();
  const normalizedStatus = normalizeText(status);
  const allowedStatuses = new Set(["finish", "cancel", "resend"]);

  if (!normalizedOrderId) {
    throw createOceanMainError("Order id tidak valid.", 400);
  }

  if (!allowedStatuses.has(normalizedStatus)) {
    throw createOceanMainError("Status update tidak valid. Gunakan finish, cancel, atau resend.", 400);
  }

  const payload = await oceanMainGet("/setStatus", {
    orderId: normalizedOrderId,
    status: normalizedStatus
  });

  statusCache.delete(`oceansim-main:status:${normalizedOrderId}`);

  return {
    status: true,
    message: extractProviderMessage(payload, `Status order berhasil diubah ke ${normalizedStatus}.`),
    orderId: readFirstText(payload?.data?.orderId, payload?.data?.order_id, payload?.orderId, normalizedOrderId),
    providerStatus: normalizedStatus
  };
}
