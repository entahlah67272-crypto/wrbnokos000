import axios from "axios";

const DEFAULT_OTPCEPAT_BASE_URL = "https://otpcepat.org/api/handler_api.php";
const DEFAULT_PROVIDER_CACHE_TTL_MS = 60_000;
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

function toSafeInteger(value) {
  const numericAmount = Math.floor(Number(value));
  if (Number.isFinite(numericAmount)) {
    return numericAmount;
  }

  if (typeof value !== "string") {
    return NaN;
  }

  const rawText = value.trim();
  if (!rawText) {
    return NaN;
  }

  const text = rawText.replace(/[^\d.,-]/g, "");
  if (!text) {
    return NaN;
  }

  const hasComma = text.includes(",");
  const hasDot = text.includes(".");

  let normalized = text;
  if (hasComma && hasDot) {
    // Treat the right-most separator as decimal and strip the others as thousands separators.
    const decimalSeparator = text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : ".";
    const thousandsSeparator = decimalSeparator === "," ? "." : ",";
    normalized = text.split(thousandsSeparator).join("");
    if (decimalSeparator === ",") {
      normalized = normalized.replace(",", ".");
    }
  } else if (hasComma && !hasDot) {
    const pieces = text.split(",");
    const decimalStyle = pieces.length === 2 && pieces[1].length <= 2;
    normalized = decimalStyle ? text.replace(",", ".") : text.split(",").join("");
  } else if (!hasComma && hasDot) {
    const pieces = text.split(".");
    const decimalStyle = pieces.length === 2 && pieces[1].length <= 2;
    normalized = decimalStyle ? text : text.split(".").join("");
  }

  const amount = Math.floor(Number(normalized));
  return Number.isFinite(amount) ? amount : NaN;
}

function toSafePositiveInteger(value) {
  const amount = toSafeInteger(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function toNonNegativeInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount >= 0 ? amount : -1;
}

function parseJsonIfString(value) {
  if (typeof value !== "string") {
    return value;
  }

  const text = value.trim();
  if (!text) {
    return value;
  }

  try {
    return JSON.parse(text);
  } catch {
    return value;
  }
}

function toArrayFromUnknown(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (!value || typeof value !== "object") {
    return [];
  }

  return Object.values(value).filter((item) => item && typeof item === "object");
}

function normalizeOtpCepatServicesPayload(payload) {
  const parsedPayload = parseJsonIfString(payload);
  const parsedData = parseJsonIfString(parsedPayload?.data);
  const rawServices = toArrayFromUnknown(parsedData);

  return rawServices
    .map((item) => {
      const serviceId = String(item?.serviceID ?? item?.serviceId ?? item?.service_id ?? item?.id ?? "").trim();
      const serviceName = String(
        item?.serviceName ??
          item?.service_name ??
          item?.name ??
          item?.service ??
          item?.serviceID ??
          item?.serviceId ??
          serviceId
      ).trim();

      return {
        serviceId,
        serviceName: serviceName || serviceId,
        price: toSafePositiveInteger(
          item?.price ??
            item?.servicePrice ??
            item?.service_price ??
            item?.harga ??
            item?.cost ??
            item?.rate
        ),
        stock: Math.max(
          0,
          Math.floor(
            toSafeInteger(item?.stock ?? item?.available ?? item?.available_stock ?? item?.qty ?? item?.quantity) || 0
          )
        ),
        category: "Server 1 OTPCepat",
        isActive: true
      };
    })
    .filter((item) => item.serviceId);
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

function createOtpCepatError(message, status = 400, payload = null) {
  const error = new Error(message || "Request ke provider Server 1 OTPCepat gagal.");
  error.status = status;
  error.payload = payload;
  error.source = "otpcepat";
  return error;
}

function getOtpCepatApiKey() {
  const apiKey = String(process.env.OTPCEPAT_API_KEY || "").trim();
  if (!apiKey) {
    throw createOtpCepatError("OTPCEPAT_API_KEY belum diisi di .env", 500);
  }
  return apiKey;
}

function normalizeOtpCepatCountryId(countryId) {
  const rawCountryId = String(countryId ?? "").trim();
  if (rawCountryId === "") {
    throw createOtpCepatError("Country ID wajib diisi.", 400);
  }

  const normalizedCountryId = toNonNegativeInteger(rawCountryId);
  if (normalizedCountryId < 0) {
    throw createOtpCepatError("Country ID tidak valid.", 400);
  }

  return String(normalizedCountryId);
}

function mapOtpCepatOrderStatus(status, hasOtp = false) {
  const normalizedStatus = normalizeText(status);

  if (normalizedStatus === "done" || normalizedStatus === "finished" || normalizedStatus === "finish") {
    return "completed";
  }

  if (
    normalizedStatus === "recieved" ||
    normalizedStatus === "received" ||
    normalizedStatus === "success" ||
    hasOtp
  ) {
    return "received";
  }

  if (normalizedStatus === "cancel" || normalizedStatus === "canceled" || normalizedStatus === "cancelled") {
    return "canceled";
  }

  if (normalizedStatus === "failed" || normalizedStatus === "expired") {
    return "failed";
  }

  if (normalizedStatus === "waiting sms" || normalizedStatus === "waiting") {
    return "waiting";
  }

  return "waiting";
}

async function otpCepatRequest(action, params = {}) {
  const apiKey = getOtpCepatApiKey();
  const url = DEFAULT_OTPCEPAT_BASE_URL;

  try {
    const response = await axios.get(url, {
      params: {
        api_key: apiKey,
        action,
        ...params
      },
      timeout: 15000
    });

    let payload = response?.data;
    
    // Try to parse if it's a string
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch {
        throw createOtpCepatError("Response provider Server 1 OTPCepat tidak valid JSON.", 502, payload);
      }
    }
    
    // Validate response structure
    if (!payload || typeof payload !== "object") {
      throw createOtpCepatError("Response provider Server 1 OTPCepat tidak valid.", 502, payload);
    }

    // Check for explicit error status
    if (payload?.status === false || payload?.status === "false" || payload?.status === 0) {
      const errorMessage = String(payload?.msg || payload?.message || "Provider Server 1 OTPCepat mengembalikan kesalahan.");
      throw createOtpCepatError(errorMessage, 400, payload);
    }

    // Validate success status
    if (!payload?.status || (payload?.status !== true && payload?.status !== 1 && payload?.status !== "true")) {
      throw createOtpCepatError("Response provider Server 1 OTPCepat status tidak valid.", 502, payload);
    }

    return payload;
  } catch (error) {
    if (error.source === "otpcepat") throw error;
    const status = error?.response?.status || error?.status || 502;
    const message = error?.response?.data?.msg || error?.message || "Gagal menghubungi provider Server 1 OTPCepat.";
    throw createOtpCepatError(message, status);
  }
}

export async function getOtpCepatServices(countryId) {
  const normalizedCountryId = normalizeOtpCepatCountryId(countryId);
  const cacheKey = `otpcepat:services:${normalizedCountryId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) return cached;

  const payload = await otpCepatRequest("getServices", { country_id: normalizedCountryId });
  
  if (!payload || typeof payload !== "object") {
    throw createOtpCepatError("Response services dari Server 1 OTPCepat tidak valid.", 502, payload);
  }
  
  const services = normalizeOtpCepatServicesPayload(payload);
  
  if (!Array.isArray(services) || !services.length) {
    throw createOtpCepatError("Tidak ada layanan tersedia untuk negara ini.", 502, payload);
  }

  writeProviderCache(cacheKey, services);
  return services;
}

export async function getOtpCepatCountries() {
  const cacheKey = "otpcepat:countries";
  const cached = readProviderCache(cacheKey);
  if (cached) return cached;

  const payload = await otpCepatRequest("getCountries");
  
  if (!payload || typeof payload !== "object") {
    throw createOtpCepatError("Response countries dari Server 1 OTPCepat tidak valid.", 502, payload);
  }
  
  const data = Array.isArray(payload?.data) ? payload.data : [];

  const countries = data.map(item => ({
    id: toNonNegativeInteger(item?.countryID),
    numberId: toNonNegativeInteger(item?.countryID),
    name: String(item?.countryName || ""),
    prefix: "",
    stockTotal: 0,
    pricelist: []
  })).filter((item) => item.id >= 0 && item.name);
  
  if (!countries.length) {
    throw createOtpCepatError("Tidak ada negara tersedia dari Server 1 OTPCepat.", 502, payload);
  }

  writeProviderCache(cacheKey, countries);
  return countries;
}

export async function getOtpCepatOperators(countryId) {
  const normalizedCountryId = normalizeOtpCepatCountryId(countryId);
  const cacheKey = `otpcepat:operators:${normalizedCountryId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) return cached;

  const payload = await otpCepatRequest("getOperators", { country_id: normalizedCountryId });
  
  if (!payload || typeof payload !== "object") {
    throw createOtpCepatError("Response operators dari Server 1 OTPCepat tidak valid.", 502, payload);
  }
  
  const data = Array.isArray(payload?.data) ? payload.data : [];
  
  const operators = data.map(item => {
    const operatorValue = String(item || "").trim();
    return {
      id: operatorValue,
      operatorId: operatorValue,
      name: operatorValue,
      image: ""
    };
  }).filter((item) => item.operatorId);
  
  if (!operators.length) {
    throw createOtpCepatError("Tidak ada operator tersedia untuk negara ini dari Server 1 OTPCepat.", 502, payload);
  }

  writeProviderCache(cacheKey, operators);
  return operators;
}

export async function createOtpCepatOrder({ countryId, serviceId, operatorId }) {
  const normalizedCountryId = normalizeOtpCepatCountryId(countryId);
  const normalizedServiceId = String(serviceId || "").trim();
  const normalizedOperatorId = String(operatorId || "").trim();
  if (!normalizedServiceId) {
    throw createOtpCepatError("Service ID wajib diisi.", 400);
  }
  if (!normalizedOperatorId) {
    throw createOtpCepatError("Operator ID wajib diisi.", 400);
  }

  const payload = await otpCepatRequest("get_order", {
    country_id: normalizedCountryId,
    service_id: normalizedServiceId,
    operator_id: normalizedOperatorId
  });

  const order = payload?.data;
  if (!order || typeof order !== "object") {
    throw createOtpCepatError("Response order Server 1 OTPCepat tidak memiliki data.", 502, payload);
  }

  const orderId = String(order?.order_id || "").trim();
  const phoneNumber = String(order?.number || "").trim();
  
  if (!orderId) {
    throw createOtpCepatError("Order ID dari Server 1 OTPCepat tidak valid.", 502, payload);
  }
  
  if (!phoneNumber) {
    throw createOtpCepatError("Nomor telepon dari Server 1 OTPCepat tidak diterima.", 502, payload);
  }

  const normalizedNumber = phoneNumber.toLowerCase();
  if (normalizedNumber === "invalid" || normalizedNumber === "error" || !phoneNumber.match(/^\d+$/)) {
    throw createOtpCepatError("Nomor telepon order tidak valid dari Server 1 OTPCepat: " + phoneNumber, 502, payload);
  }

  return {
    orderId,
    number: phoneNumber,
    status: mapOtpCepatOrderStatus(String(order?.status || "").trim()),
    sms: "",
    otpCode: "",
    price: toPositiveInteger(order?.price)
  };
}

export async function getOtpCepatOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createOtpCepatError("Order ID wajib diisi.", 400);
  }

  const payload = await otpCepatRequest("get_status", { order_id: normalizedOrderId });
  const data = payload?.data;
  
  // Handle various data types
  if (!data) {
    throw createOtpCepatError("Response status Server 1 OTPCepat tidak memiliki data.", 502, payload);
  }
  
  if (typeof data !== "object") {
    throw createOtpCepatError("Format response status Server 1 OTPCepat tidak valid.", 502, payload);
  }

  try {
    const sms = String(data?.sms || "").trim();
    const otpCode = String(data?.otp || "").trim();
    const orderStatus = String(data?.status || "").trim();
    const finalStatus = mapOtpCepatOrderStatus(orderStatus, Boolean(otpCode || sms));

    return {
      orderId: normalizedOrderId,
      number: String(data?.number || "").trim(),
      serviceName: String(data?.serviceName || data?.service_name || "").trim(),
      status: finalStatus,
      sms: sms || (otpCode ? `OTP: ${otpCode}` : ""),
      otpCode,
      expiredTime: String(data?.expired_time || "").trim()
    };
  } catch (error) {
    throw createOtpCepatError("Gagal memproses response status dari Server 1 OTPCepat: " + error?.message, 502, payload);
  }
}

export async function setOtpCepatOrderStatus(orderId, status) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    throw createOtpCepatError("Order ID wajib diisi.", 400);
  }

  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (!normalizedStatus) {
    throw createOtpCepatError("Status order wajib diisi.", 400);
  }

  let providerStatus = normalizedStatus;
  if (providerStatus === "cancel") providerStatus = "2";
  else if (providerStatus === "resend" || providerStatus === "retry") providerStatus = "3";
  else if (providerStatus === "finish" || providerStatus === "done" || providerStatus === "complete" || providerStatus === "completed") {
    providerStatus = "4";
  } else if (providerStatus === "received" || providerStatus === "recieved") {
    providerStatus = "1";
  }
  
  let payload;
  try {
    payload = await otpCepatRequest("set_status", {
      order_id: normalizedOrderId,
      status: providerStatus
    });
  } catch (error) {
    throw error;
  }

  // Validate response
  if (!payload || typeof payload !== "object") {
    throw createOtpCepatError("Response set_status dari Server 1 OTPCepat tidak valid.", 502, payload);
  }

  const responseStatus = payload?.status;
  if (responseStatus === false || responseStatus === 0 || responseStatus === "false") {
    throw createOtpCepatError(
      payload?.msg || "Gagal mengubah status order di Server 1 OTPCepat.",
      400,
      payload
    );
  }

  if (!responseStatus || (responseStatus !== true && responseStatus !== 1 && responseStatus !== "true")) {
    throw createOtpCepatError(
      "Response set_status tidak memiliki status yang valid.",
      502,
      payload
    );
  }

  return {
    status: true,
    message: payload?.msg || "Status berhasil diperbarui.",
    orderId: normalizedOrderId,
    newStatus: normalizedStatus
  };
}
