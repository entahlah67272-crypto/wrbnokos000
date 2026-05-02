const DEDUPE_STATE_KEY = Symbol.for("aryanokos.notification.dedupe.state");
const DEFAULT_TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 10_000;

function getDedupeMap() {
  if (!globalThis[DEDUPE_STATE_KEY]) {
    globalThis[DEDUPE_STATE_KEY] = new Map();
  }
  return globalThis[DEDUPE_STATE_KEY];
}

function normalizeNamespace(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return normalized || "general";
}

function normalizeKey(value) {
  return String(value || "").trim();
}

function cleanupExpiredEntries(cache, now) {
  for (const [cacheKey, entry] of cache.entries()) {
    if (!entry || now >= Number(entry.expiresAt || 0)) {
      cache.delete(cacheKey);
    }
  }

  if (cache.size <= MAX_ENTRIES) {
    return;
  }

  const sortedEntries = Array.from(cache.entries()).sort((a, b) => {
    return Number(a[1]?.expiresAt || 0) - Number(b[1]?.expiresAt || 0);
  });

  while (cache.size > MAX_ENTRIES && sortedEntries.length > 0) {
    const [oldestKey] = sortedEntries.shift();
    cache.delete(oldestKey);
  }
}

/**
 * Returns true if the caller should skip action because same key is still in TTL window.
 */
export function isWithinDedupeWindow({ namespace = "general", key, ttlMs = DEFAULT_TTL_MS } = {}) {
  const normalizedKey = normalizeKey(key);
  if (!normalizedKey) {
    return false;
  }

  const now = Date.now();
  const ttl = Math.max(1000, Math.floor(Number(ttlMs) || DEFAULT_TTL_MS));
  const cache = getDedupeMap();
  const cacheKey = `${normalizeNamespace(namespace)}:${normalizedKey}`;

  const existing = cache.get(cacheKey);
  if (existing && now < Number(existing.expiresAt || 0)) {
    return true;
  }

  cache.set(cacheKey, {
    expiresAt: now + ttl
  });
  cleanupExpiredEntries(cache, now);
  return false;
}

