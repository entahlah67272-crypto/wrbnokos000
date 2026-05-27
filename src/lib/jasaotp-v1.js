import axios from "axios";
import chalk from "chalk";
const TAG = chalk.bgCyan.black.bold(" JasaOTP-V1 ");

const DEFAULT_JASAOTP_V1_BASE_URL = "https://api.jasaotp.id/v1";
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

function readFirstText(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number" || typeof value === "bigint") {
      const normalized = String(value).trim();
      if (normalized) return normalized;
    }
  }
  return "";
}

function createJasaOtpV1Error(rawMessage, status = 400, payload = null) {
  const message = String(rawMessage || "Request ke provider JasaOTP V1 gagal.");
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
  error.source = "jasaotpv1";
  return error;
}

function getJasaOtpApiKey() {
  const apiKey = String(process.env.JASAOTP_API_KEY || "").trim();
  if (!apiKey) {
    throw createJasaOtpV1Error("JASAOTP_API_KEY belum diisi di .env", 500);
  }
  return apiKey;
}

function getJasaOtpV1BaseUrl() {
  return DEFAULT_JASAOTP_V1_BASE_URL;
}

async function jasaOtpV1Get(path, params = {}, options = {}) {
  const baseUrl = getJasaOtpV1BaseUrl();
  const url = `${baseUrl}${path}`;
  const allowBusinessFailure = Boolean(options.allowBusinessFailure);

  console.log(
    TAG,
    chalk.cyan("GET"),
    chalk.white(url),
    chalk.gray(JSON.stringify(params))
  );

  try {
    const response = await axios.get(url, {
      params,
      headers: {
        Accept: "application/json"
      },
      timeout: 15000
    });

    const payload = response?.data;

    console.log(
      TAG,
      chalk.green("✔ Response"),
      chalk.white(url),
      chalk.gray(`status=${response?.status}`)
    );

    if (!allowBusinessFailure && (payload?.success === false || Number(payload?.code) >= 400)) {
      console.error(
        TAG,
        chalk.red("✘ Business Error"),
        chalk.yellow(payload?.message || "-")
      );
      throw createJasaOtpV1Error(payload?.message || "Provider JasaOTP V1 mengembalikan response gagal.", 400, payload);
    }

    return payload;
  } catch (error) {
    if (error.source === "jasaotpv1") throw error;
    const status = error?.response?.status || 502;
    const payload = error?.response?.data || null;
    console.error(
      TAG,
      chalk.red(`✘ HTTP Error [${status}]`),
      chalk.yellow(error?.message || "-")
    );
    throw createJasaOtpV1Error(error?.message || "Gagal menghubungi provider JasaOTP V1.", status, payload);
  }
}

export async function getJasaOtpV1Countries() {
  const cacheKey = "jasaotpv1:countries";
  const ttl = Number(process.env.NOKOS_PROVIDER_CACHE_MS) || DEFAULT_PROVIDER_CACHE_TTL_MS;

  const cached = providerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    console.log(TAG, chalk.magenta("[CACHE HIT]"), chalk.gray(cacheKey));
    return cloneValue(cached.value);
  }
  console.log(TAG, chalk.yellow("[CACHE MISS]"), chalk.gray(cacheKey));

  const payload = await jasaOtpV1Get("/negara.php");
  const data = Array.isArray(payload?.data) ? payload.data : [];

  const countries = data.map((item) => {
    const numberId = Number(item?.id_negara);
    return {
      id: numberId,
      numberId,
      name: String(item?.nama_negara || "").trim(),
      prefix: "",
      image: null,
      stockTotal: 0,
      pricelist: []
    };
  }).filter((c) => c.name);

  console.log(TAG, chalk.green(`✔ Countries loaded: ${countries.length}`));

  providerCache.set(cacheKey, {
    value: cloneValue(countries),
    expiresAt: Date.now() + ttl
  });

  return countries;
}

export async function getJasaOtpV1Operators(countryId) {
  const cacheKey = `jasaotpv1:operators:${countryId}`;
  const ttl = Number(process.env.NOKOS_PROVIDER_CACHE_MS) || DEFAULT_PROVIDER_CACHE_TTL_MS;

  const cached = providerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    console.log(TAG, chalk.magenta("[CACHE HIT]"), chalk.gray(cacheKey));
    return cloneValue(cached.value);
  }
  console.log(TAG, chalk.yellow("[CACHE MISS]"), chalk.gray(cacheKey));

  const payload = await jasaOtpV1Get("/operator.php", {
    negara: countryId
  });
  const key = String(countryId);
  const operatorsRaw = payload?.data && typeof payload.data === "object" ? payload.data[key] : [];
  const list = Array.isArray(operatorsRaw) ? operatorsRaw : [];

  const operators = list.map((item) => {
    const opId = String(item || "").trim().toLowerCase();
    return {
      id: opId,
      operatorId: opId,
      name: opId,
      image: null
    };
  }).filter((o) => o.operatorId);

  if (!operators.some((o) => o.operatorId === "any")) {
    operators.unshift({ id: "any", operatorId: "any", name: "any", image: null });
  }

  console.log(TAG, chalk.green(`✔ Operators loaded: ${operators.length}`), chalk.gray(`countryId=${countryId}`));

  providerCache.set(cacheKey, {
    value: cloneValue(operators),
    expiresAt: Date.now() + ttl
  });

  return operators;
}

export async function getJasaOtpV1Services(countryId) {
  const cacheKey = `jasaotpv1:services:${countryId}`;
  const ttl = Number(process.env.NOKOS_PROVIDER_CACHE_MS) || DEFAULT_PROVIDER_CACHE_TTL_MS;

  const cached = providerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    console.log(TAG, chalk.magenta("[CACHE HIT]"), chalk.gray(cacheKey));
    return cloneValue(cached.value);
  }
  console.log(TAG, chalk.yellow("[CACHE MISS]"), chalk.gray(cacheKey));

  const payload = await jasaOtpV1Get("/layanan.php", {
    negara: countryId
  });
  const key = String(countryId);
  const servicesRaw = payload && typeof payload === "object" ? payload[key] : null;
  const entries = servicesRaw && typeof servicesRaw === "object" ? Object.entries(servicesRaw) : [];

  const services = entries.map(([id, item]) => ({
    serviceId: String(id || "").trim(),
    serviceName: String(item?.layanan || id).trim(),
    category: "JasaOTP V1",
    isActive: toPositiveInteger(item?.stok) > 0,
    image: null,
    price: toPositiveInteger(item?.harga),
    stock: toPositiveInteger(item?.stok)
  })).filter((s) => s.serviceId && s.serviceName);

  console.log(TAG, chalk.green(`✔ Services loaded: ${services.length}`), chalk.gray(`countryId=${countryId}`));

  providerCache.set(cacheKey, {
    value: cloneValue(services),
    expiresAt: Date.now() + ttl
  });

  return services;
}

export async function createJasaOtpV1Order(countryId, serviceId, operatorId) {
  console.log(
    TAG,
    chalk.blue("➕ Create Order"),
    chalk.white(`country=${countryId} service=${serviceId} operator=${operatorId || "any"}`)
  );

  const payload = await jasaOtpV1Get("/order.php", {
    api_key: getJasaOtpApiKey(),
    negara: countryId,
    layanan: serviceId,
    operator: operatorId || "any"
  });

  const orderData = payload?.data || {};
  const orderId = String(orderData?.order_id || "").trim();
  const number = String(orderData?.number || "").trim();

  if (!orderId || !number) {
    console.error(
      TAG,
      chalk.red("✘ Order incomplete"),
      chalk.yellow(payload?.message || "-")
    );
    throw createJasaOtpV1Error(payload?.message || "Response order JasaOTP V1 tidak lengkap.", 502, payload);
  }

  console.log(
    TAG,
    chalk.green("✔ Order Created"),
    chalk.white(`orderId=${orderId}`),
    chalk.cyan(`number=${number}`)
  );

  return {
    orderId,
    number,
    status: "waiting",
    sms: "",
    otpCode: "",
    price: 0
  };
}

export async function getJasaOtpV1OrderStatus(orderId) {
  console.log(TAG, chalk.blue("🔍 Check Status"), chalk.white(`orderId=${orderId}`));

  const payload = await jasaOtpV1Get("/sms.php", {
    api_key: getJasaOtpApiKey(),
    id: orderId
  }, { allowBusinessFailure: true });

  if (payload?.success === false) {
    const msg = normalizeText(payload?.message);
    if (msg.includes("tidak ditemukan") || msg.includes("not found") || msg.includes("no order")) {
      console.warn(TAG, chalk.red("✘ Order not found"), chalk.gray(`orderId=${orderId}`));
      return { orderId, status: "canceled", sms: "Order tidak ditemukan provider.", otpCode: "" };
    }
    // Treat other failures as waiting
    console.warn(TAG, chalk.yellow("⏳ Waiting (business failure)"), chalk.gray(`orderId=${orderId}`));
    return { orderId, status: "waiting", sms: "", otpCode: "" };
  }

  const rawOtp = String(payload?.data?.otp || payload?.otp || "").trim();
  const sms = String(payload?.data?.sms || payload?.sms || payload?.message || "").trim();

  // "Menunggu" means still pending for OTP
  if (!rawOtp || normalizeText(rawOtp) === "menunggu") {
    console.log(TAG, chalk.yellow("⏳ Waiting OTP"), chalk.gray(`orderId=${orderId}`));
    return {
      orderId,
      status: "waiting",
      sms: "",
      otpCode: ""
    };
  }

  const otpCode = rawOtp;

  console.log(
    TAG,
    chalk.green("✔ OTP Received"),
    chalk.white(`orderId=${orderId}`),
    chalk.cyan(`otp=${otpCode}`)
  );

  return {
    orderId,
    status: "received",
    sms: sms || `Kode OTP: ${otpCode}`,
    otpCode
  };
}

export async function setJasaOtpV1OrderStatus(orderId, status) {
  console.log(
    TAG,
    chalk.blue("🚫 Cancel Order"),
    chalk.white(`orderId=${orderId}`),
    chalk.gray(`status=${status}`)
  );

  if (status !== "cancel") {
    console.error(TAG, chalk.red("✘ Invalid status:"), chalk.yellow(status));
    throw createJasaOtpV1Error("Hanya status cancel yang didukung.", 400);
  }

  const payload = await jasaOtpV1Get("/cancel.php", {
    api_key: getJasaOtpApiKey(),
    id: orderId
  });

  console.log(
    TAG,
    chalk.green("✔ Order Cancelled"),
    chalk.white(`orderId=${orderId}`),
    chalk.cyan(`refund=${toPositiveInteger(payload?.data?.refunded_amount)}`)
  );

  return {
    status: true,
    message: payload?.message || "Pesanan berhasil dibatalkan.",
    orderId: String(payload?.data?.order_id || orderId),
    refundAmount: toPositiveInteger(payload?.data?.refunded_amount)
  };
}
