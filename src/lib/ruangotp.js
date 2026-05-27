import axios from "axios";

// Console color logging utilities
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  bgRed: "\x1b[41m",
  bgGreen: "\x1b[42m",
  bgYellow: "\x1b[43m",
  bgBlue: "\x1b[44m"
};

function log(message, color = "cyan") {
  const colorCode = colors[color] || colors.cyan;
  console.log(`${colorCode}[RuangOTP]${colors.reset} ${message}`);
}

function logError(message, error = null) {
  console.error(`${colors.bgRed}${colors.bright}[RuangOTP ERROR]${colors.reset} ${colors.red}${message}${colors.reset}`);
  if (error) {
    console.error(`${colors.dim}${error}${colors.reset}`);
  }
}

function logSuccess(message) {
  console.log(`${colors.bgGreen}${colors.bright}[RuangOTP SUCCESS]${colors.reset} ${colors.green}${message}${colors.reset}`);
}

function logWarn(message) {
  console.warn(`${colors.bgYellow}${colors.bright}[RuangOTP WARN]${colors.reset} ${colors.yellow}${message}${colors.reset}`);
}

function logInfo(message) {
  console.log(`${colors.cyan}[RuangOTP INFO]${colors.reset} ${colors.bright}${message}${colors.reset}`);
}

const DEFAULT_RUANGOTP_BASE_URL = "https://api.ruangotp.site/api/v1";
const DEFAULT_RUANGOTP_TIMEOUT_MS = 15000;
const DEFAULT_PROVIDER_CACHE_TTL_MS = 30000;
const DEFAULT_AUTO_CANCEL_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const providerCache = new Map();
const orderTimers = new Map(); // Store cancel timers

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

function createRuangOtpError(rawMessage, status = 400, payload = null) {
  const normalizedMessage = normalizeText(rawMessage);
  let message = String(rawMessage || "Request ke provider RuangOTP gagal.");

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
  error.source = "ruangotp";
  return error;
}

function getRuangOtpBaseUrl() {
  return String(process.env.RUANGOTP_BASE_URL || DEFAULT_RUANGOTP_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
}

function getRuangOtpUserId() {
  const userId = String(process.env.RUANGOTP_USER_ID || "").trim();
  if (!userId) {
    throw createRuangOtpError("RUANGOTP_USER_ID belum diisi di .env", 500);
  }
  return userId;
}

function getRuangOtpTimeoutMs() {
  const configured = Math.floor(Number(process.env.RUANGOTP_TIMEOUT_MS));
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_RUANGOTP_TIMEOUT_MS;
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

function assertSuccessfulPayload(payload, fallbackMessage = "Provider RuangOTP mengembalikan response gagal.") {
  if (payload?.success !== true) {
    throw createRuangOtpError(extractProviderMessage(payload, fallbackMessage), 400, payload);
  }
}

async function ruangOtpGet(path, params = {}) {
  const url = `${getRuangOtpBaseUrl()}${path}`;

  try {
    const response = await axios.get(url, {
      params,
      headers: {
        Accept: "application/json",
        "x-user-id": getRuangOtpUserId()
      },
      timeout: getRuangOtpTimeoutMs()
    });

    const payload = response?.data;
    assertSuccessfulPayload(payload);
    return payload;
  } catch (error) {
    const status = error?.response?.status || error?.status || 502;
    const payload = error?.response?.data || error?.payload || null;
    const message = extractProviderMessage(payload, error?.message || "Gagal menghubungi provider RuangOTP.");
    throw createRuangOtpError(message, status, payload);
  }
}

/**
 * Get list of available services (applications)
 * GET /api/v1/services/list
 */
export async function getRuangOtpServices() {
  const cacheKey = "ruangotp:services";
  const cached = readProviderCache(cacheKey);
  if (cached) {
    logInfo(`Services retrieved from cache (${cached.length} items)`);
    return cached;
  }

  logInfo("Fetching services list...");
  const payload = await ruangOtpGet("/services/list");
  const services = Array.isArray(payload?.data) ? payload.data : [];

  const normalized = services
    .map((item) => ({
      serviceId: String(item?.service_code ?? "").trim(),
      serviceName: String(item?.service_name ?? "").trim(),
      category: String(item?.category ?? "").trim(),
      isActive: item?.status === true
    }))
    .filter((item) => item.serviceId && item.serviceName)
    .sort((a, b) => a.serviceName.localeCompare(b.serviceName));

  writeProviderCache(cacheKey, normalized);
  logSuccess(`Services fetched: ${normalized.length} items`);
  return normalized;
}

/**
 * Get list of countries for a specific service
 * GET /api/v1/countries/list?service_id={serviceCode}
 */
export async function getRuangOtpCountries(serviceId) {
  const cacheKey = `ruangotp:countries:${serviceId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    logInfo(`Countries for service ${colors.bright}${serviceId}${colors.reset}${colors.cyan} retrieved from cache (${cached.length} items)${colors.reset}`);
    return cached;
  }

  logInfo(`Fetching countries for service ${colors.bright}${serviceId}${colors.reset}${colors.cyan}...${colors.reset}`);
  const payload = await ruangOtpGet("/countries/list", { service_id: serviceId });
  const countries = Array.isArray(payload?.data) ? payload.data : [];

  const normalized = countries
    .map((item) => ({
      numberId: toPositiveInteger(item?.number_id),
      countryName: String(item?.name ?? "").trim(),
      prefix: String(item?.prefix ?? "").trim(),
      stockTotal: toNonNegativeInteger(item?.stock_total),
      pricelist: normalizePricelist(item?.pricelist || [])
    }))
    .filter((item) => item.numberId && item.countryName && item.pricelist.length > 0)
    .sort((a, b) => a.countryName.localeCompare(b.countryName));

  writeProviderCache(cacheKey, normalized);
  logSuccess(`Countries fetched: ${normalized.length} countries`);
  return normalized;
}

function normalizePricelist(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => ({
      providerId: toPositiveInteger(item?.provider_id),
      serverId: toPositiveInteger(item?.server_id),
      stock: toNonNegativeInteger(item?.stock),
      price: toPositiveInteger(item?.price),
      priceFormat: String(item?.price_format ?? "").trim()
    }))
    .filter((item) => item.providerId && item.price > 0)
    .sort((a, b) => a.price - b.price);
}

/**
 * Get list of operators for a country
 * GET /api/v1/operators/list?country={countryName}&provider_id={providerId}
 */
export async function getRuangOtpOperators(countryName, providerId) {
  const cacheKey = `ruangotp:operators:${countryName}:${providerId}`;
  const cached = readProviderCache(cacheKey);
  if (cached) {
    logInfo(`Operators for ${colors.bright}${countryName}${colors.reset}${colors.cyan} (provider: ${providerId}) from cache (${cached.length} items)${colors.reset}`);
    return cached;
  }

  logInfo(`Fetching operators for ${colors.bright}${countryName}${colors.reset}${colors.cyan} (provider: ${providerId})...${colors.reset}`);
  const payload = await ruangOtpGet("/operators/list", {
    country: countryName,
    provider_id: providerId
  });

  const operators = Array.isArray(payload?.data) ? payload.data : [];

  const normalized = operators
    .map((item) => ({
      operatorId: String(item?.id ?? "").trim(),
      operatorName: String(item?.name ?? "").trim(),
      image: String(item?.image ?? "").trim()
    }))
    .filter((item) => item.operatorId && item.operatorName)
    .sort((a, b) => a.operatorName.localeCompare(b.operatorName));

  writeProviderCache(cacheKey, normalized);
  logSuccess(`Operators fetched: ${normalized.length} operators for ${countryName}`);
  return normalized;
}

/**
 * Create a new OTP order
 * GET /api/v1/orders/buy?number_id={numberId}&provider_id={providerId}&operator_id={operatorId}&expected_price={price}
 */
export async function createRuangOtpOrder({ numberId, providerId, operatorId, expectedPrice }) {
  const normalizedNumberId = toPositiveInteger(numberId);
  const normalizedProviderId = toPositiveInteger(providerId);
  const normalizedOperatorId = String(operatorId || "").trim();
  const normalizedExpectedPrice = toPositiveInteger(expectedPrice);

  if (!normalizedNumberId || !normalizedProviderId || !normalizedOperatorId || !normalizedExpectedPrice) {
    logError("Parameter order tidak lengkap");
    throw createRuangOtpError("Parameter order tidak lengkap.", 400);
  }

  logInfo(`Creating order: number=${colors.bright}${normalizedNumberId}${colors.reset}${colors.cyan}, provider=${normalizedProviderId}, operator=${normalizedOperatorId}, price=${normalizedExpectedPrice}${colors.reset}`);
  
  const payload = await ruangOtpGet("/orders/buy", {
    number_id: normalizedNumberId,
    provider_id: normalizedProviderId,
    operator_id: normalizedOperatorId,
    expected_price: normalizedExpectedPrice
  });

  const data = payload?.data;
  if (!data) {
    logError("Response order RuangOTP tidak lengkap");
    throw createRuangOtpError("Response order RuangOTP tidak lengkap.", 502, payload);
  }

  const orderId = String(data?.order_id || "").trim();
  const phoneNumber = String(data?.phone_number || "").trim();
  const price = toPositiveInteger(data?.price);
  const remainingBalance = toNonNegativeInteger(data?.remaining_balance);

  if (!orderId || !phoneNumber || !price) {
    logError("Response order RuangOTP tidak lengkap");
    throw createRuangOtpError("Response order RuangOTP tidak lengkap.", 502, payload);
  }

  logSuccess(`Order created: ${colors.bright}${orderId}${colors.reset}${colors.green} (Phone: ${phoneNumber}, Price: ${price})${colors.reset}`);
  
  return {
    orderId,
    phoneNumber,
    price,
    remainingBalance,
    status: "ACTIVE",
    otpCode: "",
    serverId: 4
  };
}

/**
 * Check order status and get OTP code
 * GET /api/v1/orders/check-status?order_id={orderId}
 */
export async function getRuangOtpOrderStatus(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    logWarn("Order id tidak valid");
    throw createRuangOtpError("Order id tidak valid.", 400);
  }

  logInfo(`Checking status for order: ${colors.bright}${normalizedOrderId}${colors.reset}${colors.cyan}...${colors.reset}`);
  
  const payload = await ruangOtpGet("/orders/check-status", {
    order_id: normalizedOrderId
  });

  const data = payload?.data;
  if (!data) {
    logError("Response status RuangOTP tidak lengkap");
    throw createRuangOtpError("Response status RuangOTP tidak lengkap.", 502, payload);
  }

  const resolvedOrderId = String(data?.order_id || normalizedOrderId).trim();
  const status = normalizeOrderStatus(String(data?.status || "").trim());
  const otpCode = String(data?.otp_code || "").trim();

  if (otpCode) {
    logSuccess(`OTP received for order ${colors.bright}${resolvedOrderId}${colors.reset}${colors.green}: ${colors.bright}${otpCode}${colors.reset}${colors.green}${colors.reset}`);
  } else {
    logInfo(`Order ${colors.bright}${resolvedOrderId}${colors.reset}${colors.cyan} status: ${status}${colors.reset}`);
  }

  return {
    orderId: resolvedOrderId,
    status,
    otpCode,
    message: data?.message || ""
  };
}

function normalizeOrderStatus(status) {
  const normalized = normalizeText(status);
  if (normalized === "active") return "waiting";
  if (normalized === "completed") return "received";
  if (normalized === "cancelled") return "cancelled";
  return normalized || "waiting";
}

/**
 * Cancel an order
 * GET /api/v1/orders/cancel?order_id={orderId}
 */
export async function cancelRuangOtpOrder(orderId) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    logWarn("Order id tidak valid untuk cancel");
    throw createRuangOtpError("Order id tidak valid.", 400);
  }

  logWarn(`Cancelling order: ${colors.bright}${normalizedOrderId}${colors.reset}${colors.yellow}...${colors.reset}`);
  
  const payload = await ruangOtpGet("/orders/cancel", {
    order_id: normalizedOrderId
  });

  const data = payload?.data;
  if (!data) {
    logError("Response cancel RuangOTP tidak lengkap");
    throw createRuangOtpError("Response cancel RuangOTP tidak lengkap.", 502, payload);
  }

  const refundAmount = toPositiveInteger(data?.refund_amount);
  const currentBalance = toNonNegativeInteger(data?.current_balance);

  logSuccess(`Order ${colors.bright}${normalizedOrderId}${colors.reset}${colors.green} cancelled. Refund: ${refundAmount}, New Balance: ${currentBalance}${colors.reset}`);

  return {
    orderId: normalizedOrderId,
    refundAmount,
    currentBalance,
    message: payload?.message || "Pesanan berhasil dibatalkan."
  };
}

/**
 * Set order status (for internal tracking)
 */
export async function setRuangOtpOrderStatus(orderId, status) {
  // RuangOTP doesn't have an endpoint to update status
  // This is for internal tracking only
  return { orderId, status };
}

/**
 * Setup auto-cancel timer for an order (5 minutes)
 */
export function setupAutoCancelTimer(orderId) {
  // Clear existing timer if any
  if (orderTimers.has(orderId)) {
    clearTimeout(orderTimers.get(orderId));
    logWarn(`Previous auto-cancel timer cleared for order ${colors.bright}${orderId}${colors.reset}${colors.yellow}${colors.reset}`);
  }

  logInfo(`Setting up auto-cancel timer for order ${colors.bright}${orderId}${colors.reset}${colors.cyan} (5 minutes)${colors.reset}`);

  // Set new timer - 5 minutes timeout
  const timerId = setTimeout(async () => {
    try {
      await cancelRuangOtpOrder(orderId);
      logSuccess(`Auto-cancelled order ${colors.bright}${orderId}${colors.reset}${colors.green} after 5 minutes${colors.reset}`);
      orderTimers.delete(orderId);
    } catch (error) {
      logError(`Failed to auto-cancel order ${orderId}`, error?.message);
      // Retry logic could be added here
    }
  }, DEFAULT_AUTO_CANCEL_TIMEOUT_MS);

  orderTimers.set(orderId, timerId);
  logSuccess(`Auto-cancel timer set for order ${colors.bright}${orderId}${colors.reset}${colors.green}${colors.reset}`);
}

/**
 * Cancel the auto-cancel timer for an order
 */
export function clearAutoCancelTimer(orderId) {
  if (orderTimers.has(orderId)) {
    clearTimeout(orderTimers.get(orderId));
    orderTimers.delete(orderId);
    logInfo(`Auto-cancel timer cleared for order ${colors.bright}${orderId}${colors.reset}${colors.cyan}${colors.reset}`);
  }
}

/**
 * Clear all timers (for cleanup)
 */
export function clearAllAutoCancelTimers() {
  logWarn(`Clearing all auto-cancel timers (${orderTimers.size} active)`);
  for (const timerId of orderTimers.values()) {
    clearTimeout(timerId);
  }
  orderTimers.clear();
  logSuccess("All auto-cancel timers cleared");
}
