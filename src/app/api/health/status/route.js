import { readDbReadonly } from "@/lib/db";
import { ensureTelegramBotStarted } from "@/lib/telegram-bot";

export const dynamic = "force-dynamic";
const HEALTH_USER_AGENT = "HealthCheck/1.0";
const CDN_SITE_PROBE_PATH = normalizeProbePath(process.env.CDN_STATUS_SITE_PATH || "/");
const CDN_ASSET_PROBE_PATH = normalizeProbePath(process.env.CDN_STATUS_ASSET_PATH || "/");

function normalizeProbePath(pathname) {
  const value = String(pathname || "").trim();
  if (!value) {
    return "/favicon.ico";
  }
  return value.startsWith("/") ? value : `/${value}`;
}

function parseUrl(value) {
  try {
    return new URL(String(value || "").trim());
  } catch {
    return null;
  }
}

function buildUrl(baseUrl, pathname = "/") {
  const parsed = parseUrl(baseUrl);
  if (!parsed) {
    return "";
  }

  try {
    return new URL(pathname, parsed.origin).toString();
  } catch {
    return "";
  }
}

function isLocalHostname(hostname) {
  const normalized = String(hostname || "").trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  if (normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1") {
    return true;
  }

  if (normalized.startsWith("10.") || normalized.startsWith("192.168.")) {
    return true;
  }

  if (normalized.startsWith("172.")) {
    const parts = normalized.split(".");
    const second = Number.parseInt(parts[1] || "", 10);
    if (second >= 16 && second <= 31) {
      return true;
    }
  }

  return false;
}

function readHeader(headers, key) {
  return String(headers?.get(key) || "").trim();
}

function inferCdnProvider(headers) {
  const server = readHeader(headers, "server").toLowerCase();
  const via = readHeader(headers, "via").toLowerCase();
  const xCache = readHeader(headers, "x-cache").toLowerCase();
  const xServedBy = readHeader(headers, "x-served-by").toLowerCase();

  if (readHeader(headers, "cf-ray") || readHeader(headers, "cf-cache-status") || server.includes("cloudflare")) {
    return "Cloudflare";
  }

  if (readHeader(headers, "x-amz-cf-id") || readHeader(headers, "x-amz-cf-pop")) {
    return "CloudFront";
  }

  if (xServedBy.includes("fastly") || via.includes("fastly")) {
    return "Fastly";
  }

  if (server.includes("akamai") || xCache.includes("akamai")) {
    return "Akamai";
  }

  if (xCache || via.includes("varnish")) {
    return "Generic Cache";
  }

  return "-";
}

function inferCacheStatus(headers) {
  const cfCacheStatus = readHeader(headers, "cf-cache-status");
  if (cfCacheStatus) {
    return cfCacheStatus;
  }

  const xCache = readHeader(headers, "x-cache");
  if (xCache) {
    return xCache;
  }

  const age = readHeader(headers, "age");
  if (age) {
    return `AGE ${age}`;
  }

  return "-";
}

function hasCdnSignal(headers) {
  const provider = inferCdnProvider(headers);
  if (provider !== "-") {
    return true;
  }

  return Boolean(
    readHeader(headers, "cf-ray") ||
      readHeader(headers, "cf-cache-status") ||
      readHeader(headers, "x-cache") ||
      readHeader(headers, "x-served-by") ||
      readHeader(headers, "x-amz-cf-id") ||
      readHeader(headers, "x-amz-cf-pop") ||
      readHeader(headers, "via")
  );
}

async function fetchWithHeadFallback(target) {
  const requestInit = {
    headers: {
      "User-Agent": HEALTH_USER_AGENT,
      "Cache-Control": "no-cache"
    },
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(8000)
  };

  let response = await fetch(target, {
    ...requestInit,
    method: "HEAD"
  });

  if (response.status === 405 || response.status === 501) {
    response = await fetch(target, {
      ...requestInit,
      method: "GET"
    });
  }

  return response;
}

function resolveAssetServerUrl() {
  const envAssetServer = String(process.env.NEXT_PUBLIC_ASSET_SERVER_URL || "").trim();
  if (!envAssetServer) {
    return "";
  }

  const parsed = parseUrl(envAssetServer);
  if (!parsed) {
    return "";
  }

  return parsed.origin;
}

async function checkAssetServer(baseUrl) {
  const startedAt = Date.now();

  try {
    const assetBaseUrl = resolveAssetServerUrl() || baseUrl;
    const target = buildUrl(assetBaseUrl, CDN_ASSET_PROBE_PATH) || buildUrl(baseUrl, CDN_ASSET_PROBE_PATH);
    const response = await fetchWithHeadFallback(target);
    const isReachable = Number(response.status || 0) > 0 && Number(response.status || 0) < 500;

    return {
      status: isReachable ? "healthy" : "degraded",
      responseTime: Date.now() - startedAt,
      details: {
        target,
        httpStatus: response.status
      }
    };
  } catch (error) {
    return {
      status: "unhealthy",
      responseTime: Date.now() - startedAt,
      error: error?.message || "Asset server check failed"
    };
  }
}

async function checkDatabase() {
  const startedAt = Date.now();

  try {
    const db = await readDbReadonly();
    const collectionCount = db && typeof db === "object" ? Object.keys(db).length : 0;

    return {
      status: collectionCount > 0 ? "healthy" : "degraded",
      responseTime: Date.now() - startedAt,
      details: {
        collections: collectionCount,
        users: Array.isArray(db?.users) ? db.users.length : 0,
        purchases: Array.isArray(db?.purchases) ? db.purchases.length : 0
      }
    };
  } catch (error) {
    return {
      status: "unhealthy",
      responseTime: Date.now() - startedAt,
      error: error?.message || "Database check failed"
    };
  }
}

function resolveHealthBaseUrl(request) {
  const envUrl = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  if (envUrl) {
    const parsed = parseUrl(envUrl);
    if (parsed) {
      return parsed.origin;
    }
  }

  try {
    const currentUrl = new URL(request.url);
    return currentUrl.origin;
  } catch {
    return "https://aryanokos.com";
  }
}

async function checkTelegramBot() {
  const startedAt = Date.now();

  try {
    await ensureTelegramBotStarted();

    return {
      status: "healthy",
      responseTime: Date.now() - startedAt,
      details: {
        polling: "active"
      }
    };
  } catch (error) {
    return {
      status: "degraded",
      responseTime: Date.now() - startedAt,
      error: error?.message || "Telegram bot check failed"
    };
  }
}

async function checkAPI(baseUrl) {
  const startedAt = Date.now();

  try {
    const target = buildUrl(baseUrl, "/api/health/ping");
    const response = await fetch(target, {
      method: "GET",
      headers: { "User-Agent": HEALTH_USER_AGENT },
      cache: "no-store",
      signal: AbortSignal.timeout(5000)
    });

    return {
      status: response.ok ? "healthy" : "degraded",
      responseTime: Date.now() - startedAt,
      details: {
        target
      }
    };
  } catch (error) {
    return {
      status: "unhealthy",
      responseTime: Date.now() - startedAt,
      error: error?.message || "API check failed"
    };
  }
}

function resolveCdnTargets(baseUrl) {
  const targets = [];
  const siteTarget = buildUrl(baseUrl, CDN_SITE_PROBE_PATH);
  if (siteTarget) {
    targets.push(siteTarget);
  }

  const assetBase = resolveAssetServerUrl();
  const assetTarget = assetBase ? buildUrl(assetBase, CDN_ASSET_PROBE_PATH) : "";
  if (assetTarget && !targets.includes(assetTarget)) {
    targets.push(assetTarget);
  }

  return targets;
}

async function checkCdn(baseUrl) {
  const startedAt = Date.now();
  const targets = resolveCdnTargets(baseUrl);

  if (targets.length === 0) {
    return {
      status: "degraded",
      responseTime: Date.now() - startedAt,
      details: {
        checkedTargets: 0,
        detectedTargets: 0,
        note: "Target CDN belum dikonfigurasi"
      }
    };
  }

  const probeResults = await Promise.allSettled(targets.map((target) => fetchWithHeadFallback(target)));
  const probeSummaries = probeResults.map((result, index) => {
    const target = targets[index];

    if (result.status !== "fulfilled") {
      return {
        target,
        ok: false,
        responseTime: 0,
        statusCode: 0,
        provider: "-",
        cacheStatus: "-",
        cdnDetected: false
      };
    }

    const response = result.value;
    const provider = inferCdnProvider(response.headers);
    const cacheStatus = inferCacheStatus(response.headers);
    const cdnDetected = hasCdnSignal(response.headers);

    return {
      target,
      ok: Number(response.status || 0) > 0 && Number(response.status || 0) < 500,
      statusCode: response.status,
      responseTime: 0,
      provider,
      cacheStatus,
      cdnDetected
    };
  });

  const successfulProbes = probeSummaries.filter((item) => item.ok);
  const detectedProbes = probeSummaries.filter((item) => item.cdnDetected);
  const failedProbes = probeSummaries.length - successfulProbes.length;
  const firstDetected = detectedProbes.find((item) => item.provider !== "-") || detectedProbes[0] || null;

  let status = "degraded";
  if (successfulProbes.length === 0) {
    status = "unhealthy";
  } else if (detectedProbes.length > 0 && failedProbes === 0) {
    status = "healthy";
  }

  const baseHostname = parseUrl(baseUrl)?.hostname || "";
  const note =
    detectedProbes.length > 0
      ? "Header CDN terdeteksi dari response edge."
      : isLocalHostname(baseHostname)
        ? "Environment lokal biasanya tidak melewati CDN edge."
        : "Belum terdeteksi header CDN pada response target.";

  return {
    status,
    responseTime: Date.now() - startedAt,
    details: {
      checkedTargets: probeSummaries.length,
      successfulTargets: successfulProbes.length,
      detectedTargets: detectedProbes.length,
      provider: firstDetected?.provider || "-",
      cacheStatus: firstDetected?.cacheStatus || "-",
      note
    }
  };
}

function mapStatusToLevel(status) {
  if (status === "healthy") return "healthy";
  if (status === "degraded") return "warning";
  return "unhealthy";
}

function normalizeResult(result) {
  if (result.status === "fulfilled") {
    return result.value;
  }

  return {
    status: "unhealthy",
    responseTime: 0,
    error: result.reason?.message || "Unknown error"
  };
}

function buildServices(assetStatus, dbStatus, botStatus, apiStatus, cdnStatus) {
  return [
    {
      name: "assets",
      iconClass: "bi-hdd-network",
      label: "Asset Server",
      description: "Server konten statis (CSS, JS, gambar)",
      status: mapStatusToLevel(assetStatus.status),
      responseTime: Number(assetStatus.responseTime || 0),
      details: assetStatus.details || {}
    },
    {
      name: "cdn",
      iconClass: "bi-cloud-arrow-down-fill",
      label: "CDN Edge",
      description: "Validasi response lewat CDN/cache edge",
      status: mapStatusToLevel(cdnStatus.status),
      responseTime: Number(cdnStatus.responseTime || 0),
      details: cdnStatus.details || {}
    },
    {
      name: "database",
      iconClass: "bi-database-fill",
      label: "Database",
      description: "Penyimpanan data utama aplikasi",
      status: mapStatusToLevel(dbStatus.status),
      responseTime: Number(dbStatus.responseTime || 0),
      details: dbStatus.details || {}
    },
    {
      name: "api",
      iconClass: "bi-globe2",
      label: "API Server",
      description: "Backend API dan pemrosesan",
      status: mapStatusToLevel(apiStatus.status),
      responseTime: Number(apiStatus.responseTime || 0),
      details: apiStatus.details || {}
    },
    {
      name: "telegram",
      iconClass: "bi-telegram",
      label: "Telegram Bot",
      description: "Bot Telegram untuk notifikasi dan support",
      status: mapStatusToLevel(botStatus.status),
      responseTime: Number(botStatus.responseTime || 0),
      details: botStatus.details || {}
    }
  ];
}

export async function GET(request) {
  try {
    const baseUrl = resolveHealthBaseUrl(request);

    const results = await Promise.allSettled([
      checkAssetServer(baseUrl),
      checkDatabase(),
      checkTelegramBot(),
      checkAPI(baseUrl),
      checkCdn(baseUrl)
    ]);

    const [assetStatus, dbStatus, botStatus, apiStatus, cdnStatus] = results.map(normalizeResult);
    const services = buildServices(assetStatus, dbStatus, botStatus, apiStatus, cdnStatus);

    const overallStatus = services.every((item) => item.status === "healthy")
      ? "healthy"
      : services.some((item) => item.status === "unhealthy")
        ? "unhealthy"
        : "warning";

    return Response.json({
      timestamp: new Date().toISOString(),
      services,
      overallStatus
    });
  } catch (error) {
    console.error("Health check error:", error);

    return Response.json(
      {
        timestamp: new Date().toISOString(),
        services: [],
        overallStatus: "unhealthy",
        error: error?.message || "Failed to check services"
      },
      { status: 500 }
    );
  }
}
