const attempts = new Map();
const MAX_TRACKED_KEYS = 5000;

function firstHeaderValue(headers, name) {
  return String(headers?.get?.(name) || "")
    .split(",")[0]
    .trim();
}

function cleanupExpired(now) {
  if (attempts.size < MAX_TRACKED_KEYS) {
    return;
  }

  for (const [key, bucket] of attempts) {
    if (!bucket || bucket.expiresAt <= now) {
      attempts.delete(key);
    }
  }

  while (attempts.size > MAX_TRACKED_KEYS) {
    const oldestKey = attempts.keys().next().value;
    if (!oldestKey) {
      break;
    }
    attempts.delete(oldestKey);
  }
}

export function getClientIpFromRequest(request) {
  return (
    firstHeaderValue(request?.headers, "cf-connecting-ip") ||
    firstHeaderValue(request?.headers, "x-real-ip") ||
    firstHeaderValue(request?.headers, "x-forwarded-for") ||
    "unknown"
  );
}

export function getAuthRateLimitKey(scope, ...parts) {
  const safeScope = String(scope || "auth").replace(/[^a-z0-9:_-]/gi, "");
  const safeParts = parts
    .map((part) => String(part || "unknown").trim().toLowerCase().replace(/[^a-z0-9@._:-]/gi, "_"))
    .filter(Boolean);

  return [safeScope, ...safeParts].join(":").slice(0, 300);
}

export function consumeAuthRateLimit(key, options = {}) {
  const limit = Number(options.limit || 10);
  const windowMs = Number(options.windowMs || 15 * 60 * 1000);
  const now = Date.now();

  cleanupExpired(now);

  const existing = attempts.get(key);
  if (!existing || existing.expiresAt <= now) {
    const bucket = {
      count: 1,
      expiresAt: now + windowMs
    };
    attempts.set(key, bucket);
    return {
      limited: false,
      remaining: Math.max(0, limit - bucket.count),
      retryAfterSeconds: Math.ceil((bucket.expiresAt - now) / 1000)
    };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.ceil((existing.expiresAt - now) / 1000);

  return {
    limited: existing.count > limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds
  };
}

export function resetAuthRateLimit(key) {
  attempts.delete(key);
}
