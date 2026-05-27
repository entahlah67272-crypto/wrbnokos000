import { getConfiguredSiteUrl, isLikelyPreviewHostname } from "@/lib/site-url";

const DEFAULT_SITE_ASSETS = {
  favicon: "/icon-192.png",
  shortcut: "/icon-192.png",
  apple: "/apple-touch-icon.png",
  logo: "/site-logo.jpg",
  ogImage: "/og-image.jpg",
  manifest192: "/icon-192.png",
  manifest512: "/icon-512.png"
};

const DEFAULT_AI_ASSISTANT_PROMPT = "Kamu adalah asisten virtual untuk website ARYANOKOS, sebuah platform untuk membeli nomor virtual dan top up saldo otomatis. Jawab pertanyaan pengguna dengan ramah, singkat, jelas, dan informatif. Gunakan bahasa Indonesia. Jika user bertanya tentang harga, saldo, order, OTP, atau pembayaran, arahkan mereka ke menu yang tepat tanpa meminta data sensitif.";
const GROQ_MODEL_OPTIONS = new Set([
  "qwen/qwen3-32b",
  "qwen-2.5-coder-32b",
  "llama-3.3-70b-versatile",
  "deepseek-r1-distill-llama-70b",
  "gemma2-9b-it"
]);

const DEFAULT_SITE_SETTINGS = {
  language: "id",
  siteName: process.env.NEXT_PUBLIC_SITE_NAME || "ARYANOKOS",
  defaultTitle: process.env.NEXT_PUBLIC_SITE_NAME || "ARYANOKOS",
  titleSuffix: process.env.NEXT_PUBLIC_SITE_NAME || "ARYANOKOS",
  metaDescription: "ARYANOKOS adalah platform penyedia nomor virtual (nokos) otomatis tercepat dan termurah. Dukungan berbagai aplikasi seperti WhatsApp, Telegram, dan top up saldo QRIS/VA real-time.",
  metaKeywords: "nokos, nomor virtual, otp, top up, otpcepat, aryanokos, beli nokos, nokos murah, otp whatsapp, otp telegram, virtual number indonesia, jasa otp, aryanokos panel, otp murah",
  metaAuthor: "ARYANOKOS",
  themeColor: "#10b981",
  themeRadius: "14px",
  themeShadow: "soft",
  telegramUsername: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || process.env.TELEGRAM_BOT_USERNAME || "",
  robots: "index, follow",
  faviconUrl: DEFAULT_SITE_ASSETS.favicon,
  logoUrl: DEFAULT_SITE_ASSETS.logo,
  ogImageUrl: DEFAULT_SITE_ASSETS.ogImage,
  ogTitle: "ARYANOKOS",
  ogDescription: "Layanan nomor virtual otomatis tercepat dan termurah.",
  maintenanceEnabled: false,
  maintenanceMessage: "",
  telegramNotificationTargets: [],
  referralBonusAmount: 0,
  nokosServerStatus: {},
  paymentFees: {},
  aiAssistantPrompt: DEFAULT_AI_ASSISTANT_PROMPT,
  aiAssistantGreeting: "Halo! Saya adalah asisten virtual ARYANOKOS. Ada yang bisa saya bantu?",
  aiAssistantModel: "qwen/qwen3-32b",
  aiAssistantThinkingLevel: "HIGH",
  aiAssistantGoogleSearchEnabled: true,
  waConnectionMethod: "QR",
  waPairingNumber: "",
  updatedAt: ""
};

function text(value) {
  return String(value || "").trim();
}

function normalizePaymentFees(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const entries = Object.entries(value);
  const normalized = {};
  for (const [key, raw] of entries) {
    const normalizedKey = text(key);
    if (!normalizedKey) {
      continue;
    }

    const amount = Math.floor(Number(raw));
    normalized[normalizedKey] = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  }

  return normalized;
}

function amount(value) {
  const normalized = Math.floor(Number(value));
  return Number.isFinite(normalized) && normalized >= 0 ? normalized : 0;
}

function isLocalHostname(hostname) {
  const normalized = text(hostname).toLowerCase();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}

function getKnownSiteHostnames() {
  const hostnames = new Set();

  try {
    hostnames.add(new URL(getConfiguredSiteUrl()).hostname.toLowerCase());
  } catch {
    // Ignore malformed runtime config and keep the normalized absolute URL as-is.
  }

  return hostnames;
}

function toRelativeSiteAsset(url) {
  const hostname = text(url?.hostname).toLowerCase();
  if (!hostname) {
    return "";
  }

  if (isLocalHostname(hostname) || isLikelyPreviewHostname(hostname) || getKnownSiteHostnames().has(hostname)) {
    return `${url.pathname}${url.search}${url.hash}`;
  }

  return "";
}

function assetUrl(value) {
  const normalized = text(value);
  if (!normalized) {
    return "";
  }

  if (normalized.startsWith("http://") || normalized.startsWith("https://") || normalized.startsWith("//")) {
    try {
      const url = new URL(normalized.startsWith("//") ? `https:${normalized}` : normalized);
      if (url.protocol === "http:" && !isLocalHostname(url.hostname)) {
        url.protocol = "https:";
      }
      const relativeSiteAsset = toRelativeSiteAsset(url);
      if (relativeSiteAsset) {
        return relativeSiteAsset;
      }
      return url.toString();
    } catch {
      return normalized;
    }
  }

  if (normalized.startsWith("/")) {
    return normalized;
  }

  return normalized;
}

function color(value) {
  const normalized = text(value);
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized) ? normalized : DEFAULT_SITE_SETTINGS.themeColor;
}

function bool(value) {
  if (value === true || value === 1) {
    return true;
  }

  const normalized = text(value).toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}

function boundedText(value, fallback, maxLength = 8000) {
  const normalized = text(value);
  if (!normalized) {
    return fallback;
  }

  return normalized.slice(0, maxLength);
}

function groqModel(value) {
  const normalized = text(value);
  if (!normalized || normalized.startsWith("gemini-")) {
    return DEFAULT_SITE_SETTINGS.aiAssistantModel;
  }
  return normalized;
}

function normalizeTelegramNotificationTargets(value) {
  let list = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === "string") {
    list = value.split(",").map(item => item.trim()).filter(Boolean);
  } else if (value) {
    list = [value];
  }

  return [
    ...new Set(
      list
        .map((item) => text(item))
        .filter(Boolean)
    )
  ];
}

function normalizeNokosServerStatus(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const entries = Object.entries(value);
  const normalized = {};
  for (const [key, raw] of entries) {
    const normalizedKey = text(key);
    if (!normalizedKey) {
      continue;
    }

    normalized[normalizedKey] = bool(raw);
  }

  return normalized;
}

export function normalizeLanguage(value) {
  const normalized = text(value).toLowerCase();
  
  const supported = ["id", "en", "ru", "ar"];
  if (supported.includes(normalized)) {
    return normalized;
  }
  
  return "id";
}

export function getDefaultSiteSettings() {
  return { ...DEFAULT_SITE_SETTINGS };
}

export function getDefaultSiteAssets() {
  return { ...DEFAULT_SITE_ASSETS };
}

function normalizeLegacyAssetUrl(value, fallback) {
  const normalized = assetUrl(value);
  if (!normalized) {
    return fallback;
  }

  if (normalized === "/logo.png" || normalized === "/favicon.png") {
    return fallback;
  }

  return normalized;
}

export function normalizeSiteSettings(value) {
  const raw = value && typeof value === "object" ? value : {};
  const siteName = text(raw.siteName) || DEFAULT_SITE_SETTINGS.siteName;
  const defaultTitle = text(raw.defaultTitle) || siteName || DEFAULT_SITE_SETTINGS.defaultTitle;
  const titleSuffix = text(raw.titleSuffix) || siteName || DEFAULT_SITE_SETTINGS.titleSuffix;
  const metaDescription = text(raw.metaDescription) || DEFAULT_SITE_SETTINGS.metaDescription;

  return {
    language: normalizeLanguage(raw.language),
    siteName,
    defaultTitle,
    titleSuffix,
    metaDescription,
    metaKeywords: text(raw.metaKeywords) || DEFAULT_SITE_SETTINGS.metaKeywords,
    metaAuthor: text(raw.metaAuthor) || siteName || DEFAULT_SITE_SETTINGS.metaAuthor,
    themeColor: color(raw.themeColor),
    themeRadius: text(raw.themeRadius) || DEFAULT_SITE_SETTINGS.themeRadius,
    themeShadow: text(raw.themeShadow) || DEFAULT_SITE_SETTINGS.themeShadow,
    telegramUsername: text(raw.telegramUsername) || DEFAULT_SITE_SETTINGS.telegramUsername,
    robots: text(raw.robots) || DEFAULT_SITE_SETTINGS.robots,
    faviconUrl: normalizeLegacyAssetUrl(raw.faviconUrl, DEFAULT_SITE_SETTINGS.faviconUrl),
    logoUrl: normalizeLegacyAssetUrl(raw.logoUrl, DEFAULT_SITE_SETTINGS.logoUrl),
    ogImageUrl: normalizeLegacyAssetUrl(raw.ogImageUrl, DEFAULT_SITE_SETTINGS.ogImageUrl),
    ogTitle: text(raw.ogTitle),
    ogDescription: text(raw.ogDescription),
    maintenanceEnabled: bool(raw.maintenanceEnabled),
    maintenanceMessage: text(raw.maintenanceMessage),
    telegramNotificationTargets: normalizeTelegramNotificationTargets(raw.telegramNotificationTargets),
    referralBonusAmount: amount(raw.referralBonusAmount),
    nokosServerStatus: normalizeNokosServerStatus(raw.nokosServerStatus),
    paymentFees: normalizePaymentFees(raw.paymentFees),
    aiAssistantPrompt: boundedText(raw.aiAssistantPrompt, DEFAULT_SITE_SETTINGS.aiAssistantPrompt),
    aiAssistantGreeting: boundedText(raw.aiAssistantGreeting, DEFAULT_SITE_SETTINGS.aiAssistantGreeting, 500),
    aiAssistantModel: groqModel(raw.aiAssistantModel),
    aiAssistantThinkingLevel: text(raw.aiAssistantThinkingLevel) || "HIGH",
    aiAssistantGoogleSearchEnabled: raw.aiAssistantGoogleSearchEnabled === undefined
      ? DEFAULT_SITE_SETTINGS.aiAssistantGoogleSearchEnabled
      : bool(raw.aiAssistantGoogleSearchEnabled),
    waConnectionMethod: text(raw.waConnectionMethod) || "QR",
    waPairingNumber: text(raw.waPairingNumber),
    updatedAt: text(raw.updatedAt)
  };
}

let siteSettingsCache = {
  value: null,
  expiresAt: 0
};

export function clearSiteSettingsCache() {
  siteSettingsCache = { value: null, expiresAt: 0 };
}

export function getSiteSettingsFromDb(db, { useCache = false } = {}) {
  const now = Date.now();
  if (useCache && siteSettingsCache.value && siteSettingsCache.expiresAt > now) {
    return JSON.parse(JSON.stringify(siteSettingsCache.value));
  }

  const settings = normalizeSiteSettings(db?.siteSettings);
  
  if (useCache) {
    siteSettingsCache = {
      value: JSON.parse(JSON.stringify(settings)),
      expiresAt: now + 15_000 // 15s cache
    };
  }

  return settings;
}

export function buildSiteTitleTemplate(settings) {
  const suffix = text(settings?.titleSuffix) || text(settings?.siteName) || DEFAULT_SITE_SETTINGS.titleSuffix;
  return suffix ? `%s | ${suffix}` : "%s";
}

export function parseMetaKeywords(value) {
  return text(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

