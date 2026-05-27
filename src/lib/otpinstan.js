import axios from "axios";

const DEFAULT_OTPINSTAN_BASE_URL = "https://otpinstan.com/api/reseller";
const DEFAULT_PROVIDER_CACHE_TTL_MS = 60_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 800;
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

function parseOtpinstanServiceId(serviceId) {
  const parts = String(serviceId || "").split(":");
  if (parts.length !== 2) {
    return null;
  }
  const countryId = toNonNegativeInteger(parts[0]);
  const service = normalizeText(parts[1]);
  if (countryId < 0 || !service) {
    return null;
  }
  return { countryId, service };
}

function cloneValue(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function readProviderCache(key) {
  const cached = providerCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    providerCache.delete(key);
    return null;
  }
  return cloneValue(cached.value);
}

function writeProviderCache(key, value) {
  providerCache.set(key, {
    value: cloneValue(value),
    expiresAt: Date.now() + DEFAULT_PROVIDER_CACHE_TTL_MS
  });
}

function createOtpinstanError(message, status = 400, payload = null) {
  const error = new Error(message || "Request ke provider OTPinstan Server 8 gagal.");
  error.status = status;
  error.payload = payload;
  error.source = "otpinstan";
  return error;
}

function getOtpinstanApiKey() {
  const apiKey = String(process.env.OTPINSTAN_API_KEY || "").trim();
  if (!apiKey) {
    throw createOtpinstanError("OTPINSTAN_API_KEY belum diisi di .env", 500);
  }
  return apiKey;
}

function getOtpinstanBaseUrl() {
  return String(process.env.OTPINSTAN_BASE_URL || DEFAULT_OTPINSTAN_BASE_URL).trim();
}

function getOtpinstanTimeout() {
  const timeout = toPositiveInteger(process.env.OTPINSTAN_TIMEOUT_MS);
  return timeout || 15000;
}

function normalizeOtpinstanCountryId(countryId) {
  const rawCountryId = String(countryId ?? "").trim();
  if (rawCountryId === "") {
    throw createOtpinstanError("Country ID wajib diisi.", 400);
  }

  const normalizedCountryId = toNonNegativeInteger(rawCountryId);
  if (normalizedCountryId < 0) {
    throw createOtpinstanError("Country ID tidak valid.", 400);
  }

  return String(normalizedCountryId);
}

function normalizeOtpinstanService(service) {
  const rawService = String(service ?? "").trim().toLowerCase();
  if (!rawService) {
    throw createOtpinstanError("Service wajib diisi.", 400);
  }
  return rawService;
}

function mapOtpinstanOrderStatus(status, hasOtp = false) {
  const normalizedStatus = normalizeText(status);

  if (normalizedStatus === "pending" || normalizedStatus === "waiting") {
    return "pending";
  }
  if (normalizedStatus === "received" || normalizedStatus === "success") {
    return hasOtp ? "received" : "pending";
  }
  if (normalizedStatus === "completed" || normalizedStatus === "done") {
    return "completed";
  }
  if (normalizedStatus === "cancelled" || normalizedStatus === "cancel" || normalizedStatus === "failed") {
    return "cancelled";
  }

  return normalizedStatus || "pending";
}

function normalizeOtpinstanCountries(payload) {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const rawCountries = Array.isArray(payload.data) ? payload.data : [];

  return rawCountries
    .map((item) => {
      const countryId = toNonNegativeInteger(item?.id);
      if (countryId < 0) return null;

      return {
        id: countryId,
        numberId: countryId,
        name: String(item?.name || "").trim(),
        isVisible: Boolean(item?.visible)
      };
    })
    .filter((item) => item && item.name);
}

function normalizeOtpinstanServices(payload) {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  // Support multiple response shapes: { data: [...] }, { services: [...] }, or [...] directly
  let rawServices;
  if (Array.isArray(payload.data)) {
    rawServices = payload.data;
  } else if (Array.isArray(payload.services)) {
    rawServices = payload.services;
  } else if (Array.isArray(payload)) {
    rawServices = payload;
  } else {
    rawServices = [];
  }

  const serviceMap = new Map();

  // Group services by country and service type
  rawServices.forEach((item) => {
    const countryId = toNonNegativeInteger(item?.country ?? item?.country_id ?? item?.countryId);
    const service = String(item?.service || item?.name || "").trim().toLowerCase();
    const price = toPositiveInteger(item?.price);

    if (countryId >= 0 && service && price > 0) {
      const key = `${countryId}-${service}`;
      if (!serviceMap.has(key)) {
        // Create serviceId that encodes both country and service
        const serviceId = `${countryId}:${service}`;
        serviceMap.set(key, {
          serviceId,
          serviceName: `${service.toUpperCase()}`,
          countryId,
          service,
          price,
          count: toPositiveInteger(item?.count ?? item?.stock),
          category: "OTPinstan Server 8",
          isActive: true
        });
      }
    }
  });

  return Array.from(serviceMap.values());
}

function normalizeOtpinstanOperators(payload) {
  // Support multiple response shapes
  let rawOperators;
  if (payload && typeof payload === "object") {
    if (Array.isArray(payload.data)) {
      rawOperators = payload.data;
    } else if (Array.isArray(payload.operators)) {
      rawOperators = payload.operators;
    } else if (Array.isArray(payload)) {
      rawOperators = payload;
    } else {
      rawOperators = [];
    }
  } else {
    rawOperators = [];
  }

  const normalized = rawOperators
    .map((item) => {
      const operatorId = String(item?.operator || item?.id || "").trim().toLowerCase();
      if (!operatorId) return null;

      return {
        operatorId,
        providerId: String(item?.provider_id || item?.providerId || "").trim(),
        name: String(item?.label || item?.name || item?.operator || "").trim(),
        price: toPositiveInteger(item?.price),
        count: toPositiveInteger(item?.count ?? item?.stock)
      };
    })
    .filter((item) => item && item.operatorId !== "any");

  // Always include "any" as the first option for maximum compatibility
  const anyOperator = {
    operatorId: "any",
    providerId: "",
    name: "any",
    price: 0,
    count: 0
  };

  return [anyOperator, ...normalized];
}

async function makeOtpinstanRequestOnce(endpoint, options = {}) {
  const baseUrl = getOtpinstanBaseUrl();
  const apiKey = getOtpinstanApiKey();
  const timeout = getOtpinstanTimeout();

  const url = `${baseUrl}${endpoint}`;

  try {
    const response = await axios({
      method: options.method || "GET",
      url,
      headers: {
        "X-Api-Key": apiKey,
        "Content-Type": "application/x-www-form-urlencoded",
        ...options.headers
      },
      data: options.data,
      params: options.params,
      timeout
    });

    if (!response.data) {
      throw createOtpinstanError("Response dari server OTPinstan kosong.", 502, null);
    }

    // Some endpoints return success=false with a message; treat as error
    if (response.data.success === false) {
      throw createOtpinstanError(
        response.data.message || "Request gagal dari provider OTPinstan.",
        response.status || 400,
        response.data
      );
    }

    return response.data;
  } catch (error) {
    if (error.source === "otpinstan") {
      throw error;
    }

    if (error.response?.data) {
      throw createOtpinstanError(
        error.response.data.message || error.message || "Request ke OTPinstan gagal.",
        error.response.status || 502,
        error.response.data
      );
    }

    const isTimeout = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
    throw createOtpinstanError(
      error.message || "Request ke OTPinstan gagal.",
      isTimeout ? 504 : 502,
      null
    );
  }
}

async function makeOtpinstanRequest(endpoint, options = {}) {
  const maxRetries = DEFAULT_MAX_RETRIES;
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await makeOtpinstanRequestOnce(endpoint, options);
    } catch (error) {
      lastError = error;

      // Do not retry on client errors (4xx) or if explicitly a source error from our code
      const status = Number(error?.status || 0);
      const shouldRetry = attempt < maxRetries && (status === 0 || status >= 500);

      if (!shouldRetry) {
        throw error;
      }

      // Exponential backoff
      await new Promise((resolve) => setTimeout(resolve, DEFAULT_RETRY_DELAY_MS * (attempt + 1)));
    }
  }

  throw lastError;
}

export async function getOtpinstanCountries() {
  const cacheKey = "otpinstan:countries";
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const response = await makeOtpinstanRequest("/countries.php");
    const countries = normalizeOtpinstanCountries(response);
    writeProviderCache(cacheKey, countries);
    return countries;
  } catch (error) {
    throw error;
  }
}

export async function getOtpinstanServices() {
  const cacheKey = "otpinstan:services";
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const response = await makeOtpinstanRequest("/services.php");
    const services = normalizeOtpinstanServices(response);
    writeProviderCache(cacheKey, services);
    return services;
  } catch (error) {
    throw error;
  }
}

export async function getOtpinstanOperators(countryId, service) {
  const normalizedCountryId = normalizeOtpinstanCountryId(countryId);
  const normalizedService = normalizeOtpinstanService(service);

  const cacheKey = `otpinstan:operators:${normalizedCountryId}:${normalizedService}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const response = await makeOtpinstanRequest("/operators.php", {
      params: {
        service: normalizedService,
        country: normalizedCountryId
      }
    });

    const operators = normalizeOtpinstanOperators(response);
    writeProviderCache(cacheKey, operators);
    return operators;
  } catch (error) {
    throw error;
  }
}

export async function createOtpinstanOrder({ countryId, serviceId, operatorId = "any" }) {
  const parsedService = parseOtpinstanServiceId(serviceId);
  if (!parsedService) {
    throw createOtpinstanError("Service ID tidak valid.", 400);
  }

  const normalizedCountryId = normalizeOtpinstanCountryId(countryId);
  const normalizedOperatorId = String(operatorId || "any").trim().toLowerCase();

  // Verify that the parsed countryId matches the provided countryId
  if (String(parsedService.countryId) !== normalizedCountryId) {
    throw createOtpinstanError("Service tidak tersedia untuk negara yang dipilih.", 400);
  }

  try {
    // Build the request body
    const formData = new URLSearchParams();
    formData.append("service", parsedService.service);
    formData.append("country", normalizedCountryId);
    if (normalizedOperatorId && normalizedOperatorId !== "any") {
      formData.append("operator", normalizedOperatorId);
    }

    const response = await makeOtpinstanRequest("/order.php", {
      method: "POST",
      data: formData.toString(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      }
    });

    const orderId = String(response.order_id || "").trim();
    const phone = String(response.phone || "").trim();
    const price = toPositiveInteger(response.price);

    if (!orderId || !phone || !price) {
      throw createOtpinstanError(
        "Response order tidak lengkap dari provider OTPinstan.",
        502,
        response
      );
    }

    return {
      orderId,
      phone,
      price,
      status: "pending",
      source: "otpinstan"
    };
  } catch (error) {
    throw error;
  }
}

export async function getOtpinstanOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createOtpinstanError("Order ID wajib diisi.", 400);
  }

  try {
    const response = await makeOtpinstanRequest("/check.php", {
      params: {
        order_id: normalizedOrderId
      }
    });

    const otp = String(response.otp || "").trim();
    const status = mapOtpinstanOrderStatus(response.status, Boolean(otp));

    return {
      orderId: normalizedOrderId,
      phone: String(response.phone || "").trim(),
      status,
      otp: otp || null,
      source: "otpinstan"
    };
  } catch (error) {
    throw error;
  }
}

export async function setOtpinstanOrderStatus(orderId, action = "cancel") {
  const normalizedOrderId = String(orderId || "").trim();
  const normalizedAction = String(action || "cancel").trim().toLowerCase();

  if (!normalizedOrderId) {
    throw createOtpinstanError("Order ID wajib diisi.", 400);
  }

  // Only cancel action is supported by OTPinstan
  if (normalizedAction !== "cancel") {
    // For non-cancel actions, just return the current status
    return getOtpinstanOrderStatus(normalizedOrderId);
  }

  try {
    await cancelOtpinstanOrder(normalizedOrderId);
    return {
      orderId: normalizedOrderId,
      status: "cancelled",
      source: "otpinstan"
    };
  } catch (error) {
    throw error;
  }
}

export async function cancelOtpinstanOrder(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createOtpinstanError("Order ID wajib diisi.", 400);
  }

  try {
    const formData = new URLSearchParams();
    formData.append("order_id", normalizedOrderId);

    const response = await makeOtpinstanRequest("/cancel.php", {
      method: "POST",
      data: formData.toString(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      }
    });

    return {
      orderId: normalizedOrderId,
      refunded: toPositiveInteger(response.refunded),
      message: String(response.message || "Order berhasil dibatalkan.").trim(),
      source: "otpinstan"
    };
  } catch (error) {
    throw error;
  }
}
