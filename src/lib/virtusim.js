import axios from "axios";
import { extractOtpCode } from "@/lib/oceansim";
import { getProxyImageUrl } from "@/lib/image-proxy";

const DEFAULT_VIRTUSIM_BASE_URL = "https://virtusim.com/api/v2/json.php";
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

function createVirtuSimError(rawMessage, status = 400, payload = null) {
  const normalized = normalizeText(rawMessage);
  let message = String(rawMessage || "Request ke provider VirtuSIM gagal.");

  if (normalized.includes("api key") || normalized.includes("unauthorized") || normalized.includes("bad_key")) {
    message = "Konfigurasi VIRTUSIM_API_KEY tidak valid atau belum aktif.";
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
  error.source = "virtusim";
  return error;
}

function getVirtuSimApiKey() {
  const apiKey = String(process.env.VIRTUSIM_API_KEY || "").trim();
  if (!apiKey) {
    throw createVirtuSimError("VIRTUSIM_API_KEY belum diisi di .env", 500);
  }
  return apiKey;
}

function getVirtuSimBaseUrl() {
  return String(process.env.VIRTUSIM_BASE_URL || DEFAULT_VIRTUSIM_BASE_URL).trim();
}

async function virtusimGet(params = {}) {
  const baseUrl = getVirtuSimBaseUrl();
  const apiKey = getVirtuSimApiKey();

  try {
    const response = await axios.get(baseUrl, {
      params: {
        ...params,
        api_key: apiKey
      },
      timeout: 15000
    });

    const payload = response?.data;
    
    // VirtuSIM often returns errors as { status: false, message: "..." } or similar
    // The Postman doc suggests a successful response might look like:
    // { "status": "success", "data": ... } or directly the array/object.
    // However, many of these "nokos" APIs return { message: "ACCESS_READY", ... }
    
    if (payload?.status === "error" || payload?.status === "fail") {
       throw createVirtuSimError(payload?.message || "Provider VirtuSIM mengembalikan error.", 400, payload);
    }

    return payload;
  } catch (error) {
    if (error.source === "virtusim") throw error;
    const status = error?.response?.status || 502;
    const payload = error?.response?.data || null;
    throw createVirtuSimError(error?.message || "Gagal menghubungi provider VirtuSIM.", status, payload);
  }
}

function normalizeOrderStatus(rawStatus) {
  const normalized = normalizeText(rawStatus);
  
  // VirtuSIM statuses: 
  // STATUS_WAIT_CODE -> waiting
  // STATUS_OK -> received
  // STATUS_CANCEL -> canceled
  // STATUS_ACCESS -> ??
  
  if (normalized.includes("wait") || normalized.includes("pending") || normalized.includes("waiting")) {
    return "waiting";
  }
  
  if (normalized.includes("ok") || normalized.includes("success") || normalized.includes("received")) {
    return "received";
  }
  
  if (normalized.includes("cancel") || normalized.includes("canceled") || normalized.includes("cancelld")) {
    return "canceled";
  }
  
  if (normalized.includes("finish") || normalized.includes("completed") || normalized.includes("complete")) {
    return "completed";
  }

  if (normalized.includes("fail") || normalized.includes("expired") || normalized.includes("timeout")) {
    return "failed";
  }

  return "waiting";
}

export async function getVirtuSimServices(country) {
  const cacheKey = `virtusim:services:${country || "all"}`;
  const ttl = Number(process.env.NOKOS_PROVIDER_CACHE_MS) || DEFAULT_PROVIDER_CACHE_TTL_MS;
  
  const cached = providerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cloneValue(cached.value);
  }

  const params = { action: "services" };
  if (country) params.country = country;

  const payload = await virtusimGet(params);
  const data = Array.isArray(payload) ? payload : payload?.data || [];
  
  let services = data.map(item => ({
    serviceId: String(item?.id || "").trim(),
    serviceName: String(item?.name || "").trim(),
    category: "VirtuSIM",
    isActive: true,
    image: getProxyImageUrl(item?.image),
    price: toPositiveInteger(item?.price),
    stock: toPositiveInteger(item?.stock)
  })).filter(s => s.serviceId && s.serviceName);

  // If no country is specified, the user is picking an Application first.
  // Group by unique name to show only one entry per application in the main menu.
  if (!country) {
    const seen = new Set();
    const unique = [];
    for (const s of services) {
      if (!seen.has(s.serviceName)) {
        seen.add(s.serviceName);
        // For the general list, use name as ID so countries route knows what to filter
        unique.push({
          ...s,
          serviceId: s.serviceName 
        });
      }
    }
    services = unique;
  }

  providerCache.set(cacheKey, {
    value: cloneValue(services),
    expiresAt: Date.now() + ttl
  });

  return services;
}

export async function getVirtuSimCountries(serviceName) {
  const cacheKey = `virtusim:countries:filter:${serviceName || "all"}`;
  const ttl = Number(process.env.NOKOS_PROVIDER_CACHE_MS) || DEFAULT_PROVIDER_CACHE_TTL_MS;

  const cached = providerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cloneValue(cached.value);
  }

  // To find countries for a specific service, we must fetch the global services list
  // and see which countries support that specific service name.
  const payload = await virtusimGet({ action: "services" });
  const data = Array.isArray(payload) ? payload : payload?.data || [];

  let countries = [];
  if (serviceName) {
    const normalizedTarget = normalizeText(serviceName);
    // Filter services that match the name, then extract their countries
    countries = data
      .filter(item => normalizeText(item?.name) === normalizedTarget)
      .map(item => ({
        id: String(item?.country || "").trim(), // Use country name as ID for next steps
        name: String(item?.country || "").trim(),
        image: getProxyImageUrl(item?.image),
        // Important: Store the actual service numeric ID as metadata or price info
        // The frontend uses 'id' and 'name'.
        serviceId: String(item?.id || "").trim(),
        price: toPositiveInteger(item?.price),
        stock: toPositiveInteger(item?.stock)
      }))
      .filter(c => c.name);
  } else {
    // Standard list countries (fallback)
    const countryPayload = await virtusimGet({ action: "list_country" });
    const countryData = Array.isArray(countryPayload) ? countryPayload : countryPayload?.data || [];
    countries = countryData.map(item => ({
      id: String(item?.name || "").trim(),
      name: String(item?.name || "").trim(),
      image: getProxyImageUrl(item?.image),
      isoCode: String(item?.iso || "").trim().toLowerCase()
    })).filter(c => c.name);
  }

  providerCache.set(cacheKey, {
    value: cloneValue(countries),
    expiresAt: Date.now() + ttl
  });

  return countries;
}

export async function getVirtuSimOperators(country) {
  if (!country) throw createVirtuSimError("Negara wajib diisi untuk list operator.", 400);

  const cacheKey = `virtusim:operators:${country}`;
  const ttl = Number(process.env.NOKOS_PROVIDER_CACHE_MS) || DEFAULT_PROVIDER_CACHE_TTL_MS;

  const cached = providerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cloneValue(cached.value);
  }

  const payload = await virtusimGet({ action: "list_operator", country });
  const data = Array.isArray(payload) ? payload : payload?.data || [];

  const operators = data.map(item => ({
    id: String(item?.name || "").trim(),
    operatorId: String(item?.name || "").trim(),
    name: String(item?.name || "").trim(),
    image: getProxyImageUrl(item?.image)
  })).filter(o => o.name);

  providerCache.set(cacheKey, {
    value: cloneValue(operators),
    expiresAt: Date.now() + ttl
  });

  return operators;
}

export async function createVirtuSimOrder({ serviceId, operator }) {
  if (!serviceId) throw createVirtuSimError("Service ID wajib diisi.", 400);

  const payload = await virtusimGet({
    action: "order",
    service: serviceId,
    operator: operator || "any"
  });

  // Example success response: { "status": "success", "id": 12345, "number": "628xxx", "price": 1000 }
  const data = payload?.data || payload;
  const orderId = String(data?.id || "").trim();
  const number = String(data?.number || "").trim();

  if (!orderId || !number) {
    throw createVirtuSimError(payload?.message || "Response order VirtuSIM tidak lengkap.", 502, payload);
  }

  return {
    orderId,
    number,
    status: "waiting",
    sms: "",
    otpCode: "",
    price: toPositiveInteger(data?.price)
  };
}

export async function getVirtuSimOrderStatus(orderId) {
  if (!orderId) throw createVirtuSimError("Order ID wajib diisi.", 400);

  const payload = await virtusimGet({
    action: "status",
    id: orderId
  });

  // Example success: { "status": "success", "data": { "status": "STATUS_OK", "sms": "Your code is 1234", "number": "..." } }
  const data = payload?.data || payload;
  if (!data) throw createVirtuSimError("Gagal mengambil status order.", 502, payload);

  const rawStatus = String(data?.status || "waiting");
  const sms = String(data?.sms || "").trim();
  const otpCode = extractOtpCode(sms);
  
  let status = normalizeOrderStatus(rawStatus);
  if (otpCode && status === "waiting") {
    status = "received";
  }

  return {
    orderId,
    number: String(data?.number || "").trim(),
    status,
    sms,
    otpCode
  };
}

export async function setVirtuSimOrderStatus(orderId, status) {
  if (!orderId) throw createVirtuSimError("Order ID wajib diisi.", 400);

  let statusCode = "1"; // Ready
  const normalized = normalizeText(status);

  if (normalized === "cancel") {
    statusCode = "2";
  } else if (normalized === "resend" || normalized === "retry") {
    statusCode = "3";
  } else if (normalized === "finish" || normalized === "complete" || normalized === "done") {
    statusCode = "4";
  }

  const payload = await virtusimGet({
    action: "set_status",
    id: orderId,
    status: statusCode
  });

  return {
    status: true,
    message: payload?.message || "Status berhasil diperbarui.",
    orderId
  };
}
