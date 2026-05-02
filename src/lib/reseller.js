import crypto from "crypto";
import { generateId } from "@/lib/security";

const RESELLER_REQUEST_STATUSES = new Set(["pending", "approved", "rejected"]);
const API_KEY_STATUSES = new Set(["active", "revoked"]);

function text(value) {
  return String(value || "").trim();
}

function lower(value) {
  return text(value).toLowerCase();
}

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function hasResellerRole(user) {
  const role = lower(user?.role);
  return role === "reseller" || role === "admin";
}

export function isSuspendedUser(user) {
  return lower(user?.status) === "suspended";
}

export function normalizeResellerRequestStatus(value) {
  const normalized = lower(value);
  return RESELLER_REQUEST_STATUSES.has(normalized) ? normalized : "pending";
}

export function normalizeApiKeyStatus(value) {
  const normalized = lower(value);
  return API_KEY_STATUSES.has(normalized) ? normalized : "active";
}

function normalizeApiKeyLabel(value) {
  const normalized = text(value);
  if (!normalized) {
    return "Primary Key";
  }

  return normalized.slice(0, 80);
}

export function normalizeIpAddress(value) {
  const normalized = text(value).toLowerCase();
  if (!normalized) {
    return "";
  }

  if (normalized.startsWith("::ffff:")) {
    return normalized.slice("::ffff:".length);
  }

  return normalized;
}

export function normalizeIpWhitelist(value) {
  let items = [];
  if (Array.isArray(value)) {
    items = value;
  } else if (typeof value === "string") {
    items = value.split(/[\n,]+/);
  } else if (value) {
    items = [value];
  }

  const seen = new Set();
  const normalized = [];
  for (const item of items) {
    const ip = normalizeIpAddress(item);
    if (!ip || seen.has(ip) || ip.length > 64) {
      continue;
    }

    seen.add(ip);
    normalized.push(ip);
    if (normalized.length >= 50) {
      break;
    }
  }

  return normalized;
}

export function normalizeResellerRequest(record) {
  const source = record && typeof record === "object" ? record : {};
  return {
    id: text(source.id),
    userId: text(source.userId),
    fullName: text(source.fullName),
    businessName: text(source.businessName),
    contact: text(source.contact),
    reason: text(source.reason),
    useCase: text(source.useCase),
    monthlyOrders: toPositiveInteger(source.monthlyOrders),
    status: normalizeResellerRequestStatus(source.status),
    reviewNote: text(source.reviewNote),
    reviewedBy: text(source.reviewedBy),
    reviewedAt: text(source.reviewedAt),
    createdAt: text(source.createdAt),
    updatedAt: text(source.updatedAt)
  };
}

export function sanitizeResellerRequest(record) {
  const normalized = normalizeResellerRequest(record);
  return {
    id: normalized.id,
    userId: normalized.userId,
    fullName: normalized.fullName,
    businessName: normalized.businessName,
    contact: normalized.contact,
    reason: normalized.reason,
    useCase: normalized.useCase,
    monthlyOrders: normalized.monthlyOrders,
    status: normalized.status,
    reviewNote: normalized.reviewNote,
    reviewedAt: normalized.reviewedAt,
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt
  };
}

export function normalizeApiKeyRecord(record) {
  const source = record && typeof record === "object" ? record : {};
  return {
    id: text(source.id),
    userId: text(source.userId),
    label: normalizeApiKeyLabel(source.label),
    keyHash: text(source.keyHash),
    keyPrefix: text(source.keyPrefix),
    keyLast4: text(source.keyLast4).slice(-4),
    status: normalizeApiKeyStatus(source.status),
    allowedIps: normalizeIpWhitelist(source.allowedIps),
    createdAt: text(source.createdAt),
    lastUsedAt: text(source.lastUsedAt),
    revokedAt: text(source.revokedAt)
  };
}

export function sanitizeApiKeyRecord(record) {
  const normalized = normalizeApiKeyRecord(record);
  return {
    id: normalized.id,
    label: normalized.label,
    keyPrefix: normalized.keyPrefix,
    keyLast4: normalized.keyLast4,
    status: normalized.status,
    allowedIps: normalized.allowedIps,
    createdAt: normalized.createdAt,
    lastUsedAt: normalized.lastUsedAt,
    revokedAt: normalized.revokedAt
  };
}

export function hashApiKey(apiKey) {
  return crypto.createHash("sha256").update(text(apiKey)).digest("hex");
}

function safeHashEqual(leftHash, rightHash) {
  const left = text(leftHash);
  const right = text(rightHash);
  if (!left || !right || left.length !== right.length) {
    return false;
  }

  try {
    return crypto.timingSafeEqual(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
  } catch {
    return false;
  }
}

export function createRawApiKey() {
  return `nk_live_${crypto.randomBytes(24).toString("hex")}`;
}

export function createApiKeyForUser(userId, label = "") {
  const rawKey = createRawApiKey();
  const now = new Date().toISOString();
  const normalizedUserId = text(userId);
  const record = {
    id: generateId("rkey"),
    userId: normalizedUserId,
    label: normalizeApiKeyLabel(label),
    keyHash: hashApiKey(rawKey),
    keyPrefix: rawKey.slice(0, 12),
    keyLast4: rawKey.slice(-4),
    status: "active",
    allowedIps: [],
    createdAt: now,
    lastUsedAt: "",
    revokedAt: ""
  };

  return {
    rawKey,
    record
  };
}

export function resolveApiKeyFromRequest(request) {
  const headerKey = text(request.headers.get("x-api-key"));
  if (headerKey) {
    return headerKey;
  }

  const authorization = text(request.headers.get("authorization"));
  if (authorization.toLowerCase().startsWith("bearer ")) {
    return text(authorization.slice(7));
  }

  try {
    const { searchParams } = new URL(request.url);
    return (
      text(searchParams.get("apikey")) ||
      text(searchParams.get("apiKey")) ||
      text(searchParams.get("key"))
    );
  } catch {
    return "";
  }
}

export function findMatchingApiKeyRecord(db, rawApiKey) {
  const providedHash = hashApiKey(rawApiKey);
  const apiKeys = Array.isArray(db?.apiKeys) ? db.apiKeys : [];

  for (const item of apiKeys) {
    const normalized = normalizeApiKeyRecord(item);
    if (normalized.status !== "active" || !normalized.keyHash) {
      continue;
    }

    if (safeHashEqual(normalized.keyHash, providedHash)) {
      return normalized;
    }
  }

  return null;
}

export function getUserApiKeys(db, userId, includeRevoked = false) {
  const targetUserId = text(userId);
  const apiKeys = Array.isArray(db?.apiKeys) ? db.apiKeys : [];

  return apiKeys
    .map((item) => normalizeApiKeyRecord(item))
    .filter((item) => item.userId === targetUserId && (includeRevoked || item.status === "active"))
    .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0));
}

export function getUserResellerRequests(db, userId) {
  const targetUserId = text(userId);
  const requests = Array.isArray(db?.resellerRequests) ? db.resellerRequests : [];

  return requests
    .map((item) => normalizeResellerRequest(item))
    .filter((item) => item.userId === targetUserId)
    .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0));
}

export function getLatestUserResellerRequest(db, userId) {
  const requests = getUserResellerRequests(db, userId);
  return requests[0] || null;
}

export function normalizeApiRequestLog(record) {
  const source = record && typeof record === "object" ? record : {};
  return {
    id: text(source.id),
    userId: text(source.userId),
    apiKeyId: text(source.apiKeyId),
    keyPrefix: text(source.keyPrefix),
    ip: normalizeIpAddress(source.ip),
    method: text(source.method).toUpperCase() || "GET",
    path: text(source.path),
    query: text(source.query),
    userAgent: text(source.userAgent),
    createdAt: text(source.createdAt)
  };
}

export function sanitizeApiRequestLog(record) {
  const normalized = normalizeApiRequestLog(record);
  return {
    id: normalized.id,
    apiKeyId: normalized.apiKeyId,
    keyPrefix: normalized.keyPrefix,
    ip: normalized.ip,
    method: normalized.method,
    path: normalized.path,
    query: normalized.query,
    userAgent: normalized.userAgent,
    createdAt: normalized.createdAt
  };
}

export function getUserApiRequestLogs(db, userId, limit = 200) {
  const targetUserId = text(userId);
  const logs = Array.isArray(db?.apiRequestLogs) ? db.apiRequestLogs : [];
  const max = Math.max(1, Math.min(1000, Math.floor(Number(limit) || 200)));

  return logs
    .map((item) => normalizeApiRequestLog(item))
    .filter((item) => item.userId === targetUserId)
    .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
    .slice(0, max);
}
