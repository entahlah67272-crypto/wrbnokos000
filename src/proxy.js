import { NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, isCsrfExemptPath, isMutationMethod } from "@/lib/csrf-config";

const SUPPORTED_LOCALES = new Set(["id", "en", "ar", "ru"]);
const DEFAULT_LOCALE = "id";
const LANGUAGE_COOKIE_NAME = "aryashop_ui_language";
const PUBLIC_FILE = /\.[^/]+$/;
const STATUS_PAGE_REGEX = /^\/(400|401|403|405|429|500|503)$/;
const MAINTENANCE_CACHE_TTL_MS = 0;
const MAINTENANCE_FAILURE_TTL_MS = 1_000;
const SERVER_ACTION_HEADER = "next-action";
const SESSION_COOKIE_NAME = "virtual_number_session";

let maintenanceCache = {
  enabled: false,
  expiresAt: 0
};

function markNoStore(response) {
  response.headers.set("cache-control", "no-store, no-cache, max-age=0, must-revalidate");
  response.headers.set("pragma", "no-cache");
  response.headers.set("expires", "0");
  response.headers.set("surrogate-control", "no-store");
  return response;
}

function resolveLocaleFromRequest(request) {
  const cookieLocale = String(request.cookies.get(LANGUAGE_COOKIE_NAME)?.value || "")
    .trim()
    .toLowerCase();
  if (SUPPORTED_LOCALES.has(cookieLocale)) {
    return cookieLocale;
  }

  const acceptLanguage = String(request.headers.get("accept-language") || "").toLowerCase();
  if (acceptLanguage.startsWith("en") || acceptLanguage.includes(",en") || acceptLanguage.includes(" en")) {
    return "en";
  }

  return DEFAULT_LOCALE;
}

function shouldBypass(pathname) {
  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/uploads") ||
    pathname.startsWith("/images") ||
    pathname.startsWith("/payment-icon") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/robots") ||
    pathname.startsWith("/sitemap")
  ) {
    return true;
  }

  return PUBLIC_FILE.test(pathname);
}

function resolveLocalizedPath(pathname) {
  const firstSegment = String(pathname.split("/")[1] || "").toLowerCase();
  if (!SUPPORTED_LOCALES.has(firstSegment)) {
    return {
      localeFromPath: "",
      normalizedPath: pathname || "/"
    };
  }

  let normalizedPath = pathname === `/${firstSegment}` ? "/" : pathname.slice(firstSegment.length + 1);
  if (normalizedPath && !normalizedPath.startsWith("/")) {
    normalizedPath = `/${normalizedPath}`;
  }
  if (!normalizedPath) {
    normalizedPath = "/";
  }

  return {
    localeFromPath: firstSegment,
    normalizedPath
  };
}

function canBypassMaintenance(normalizedPath) {
  if (!normalizedPath) {
    return false;
  }

  if (normalizedPath === "/login") {
    return true;
  }

  if (normalizedPath.startsWith("/admin")) {
    return true;
  }

  return STATUS_PAGE_REGEX.test(normalizedPath);
}

async function resolveMaintenanceMode(request) {
  const now = Date.now();
  if (MAINTENANCE_CACHE_TTL_MS > 0 && now < maintenanceCache.expiresAt) {
    return maintenanceCache.enabled;
  }

  try {
    const endpoint = new URL("/api/site-settings", request.url);
    endpoint.searchParams.set("maintenanceCheck", "1");

    const response = await fetch(endpoint, {
      cache: "no-store",
      headers: {
        accept: "application/json"
      }
    });

    if (response.ok) {
      const data = await response.json();
      const enabled = Boolean(data?.siteSettings?.maintenanceEnabled);
      maintenanceCache = {
        enabled,
        expiresAt: MAINTENANCE_CACHE_TTL_MS > 0 ? now + MAINTENANCE_CACHE_TTL_MS : 0
      };
      return enabled;
    }
  } catch {
    
  }

  maintenanceCache = {
    ...maintenanceCache,
    expiresAt: now + MAINTENANCE_FAILURE_TTL_MS
  };
  return maintenanceCache.enabled;
}

function setLanguageCookie(response, language) {
  response.cookies.set(LANGUAGE_COOKIE_NAME, language, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production"
  });
}

function isLocalHostname(hostname) {
  const normalized = String(hostname || "").trim().toLowerCase();
  if (normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1") {
    return true;
  }
  
  if (normalized.startsWith("192.168.") || normalized.startsWith("10.")) {
    return true;
  }
  if (normalized.startsWith("172.")) {
    const parts = normalized.split(".");
    const second = parseInt(parts[1], 10);
    if (second >= 16 && second <= 31) {
      return true;
    }
  }
  
  return false;
}

function isHttpsRequest(request) {
  // Check common proxy headers first
  const forwardedProto = String(request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (forwardedProto === "https") {
    return true;
  }

  const forwardedSsl = String(request.headers.get("x-forwarded-ssl") || "").toLowerCase();
  if (forwardedSsl === "on") {
    return true;
  }

  const cfVisitor = String(request.headers.get("cf-visitor") || "");
  if (cfVisitor.includes('"scheme":"https"')) {
    return true;
  }

  // If we have x-forwarded-proto and it's NOT https, then it's definitely HTTP
  if (forwardedProto === "http") {
    return false;
  }

  // Fallback for some proxies that indicate secure connection without proto
  if (request.headers.get("x-https") === "on" || request.headers.get("x-forwarded-port") === "443") {
    return true;
  }

  const proto = request.nextUrl.protocol;
  return proto === "https:" || proto === "https";
}

function isApiMutationRequest(pathname, method) {
  return pathname.startsWith("/api/") && isMutationMethod(method);
}

function firstHeaderToken(request, headerName) {
  return String(request.headers.get(headerName) || "")
    .split(",")[0]
    .trim();
}

function parseOriginSafely(value) {
  const normalized = String(value || "").trim();
  if (!normalized) {
    return null;
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizeHostForTrust(hostname) {
  return String(hostname || "").trim().toLowerCase().replace(/^www\./, "");
}

function collectTrustedOrigins(request) {
  const trustedOrigins = new Set();

  const addOrigin = (value) => {
    const parsed = parseOriginSafely(value);
    if (parsed) {
      trustedOrigins.add(parsed.origin);
    }
  };

  addOrigin(request.nextUrl.origin);

  const forwardedHost = firstHeaderToken(request, "x-forwarded-host");
  const host = firstHeaderToken(request, "host");
  const forwardedProto = firstHeaderToken(request, "x-forwarded-proto").toLowerCase();
  const requestProto = request.nextUrl.protocol.replace(":", "").toLowerCase();
  const protocol = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : requestProto;

  if (forwardedHost) {
    addOrigin(`${protocol}://${forwardedHost}`);
  }
  if (host) {
    addOrigin(`${protocol}://${host}`);
  }

  addOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  addOrigin(process.env.SITE_URL);

  return trustedOrigins;
}

function isTrustedRequestOrigin(value, trustedOrigins) {
  const candidate = parseOriginSafely(value);
  if (!candidate) {
    return false;
  }

  if (trustedOrigins.has(candidate.origin)) {
    return true;
  }

  const candidateHost = normalizeHostForTrust(candidate.hostname);
  for (const trusted of trustedOrigins) {
    const trustedUrl = parseOriginSafely(trusted);
    if (!trustedUrl) {
      continue;
    }
    if (normalizeHostForTrust(trustedUrl.hostname) === candidateHost) {
      return true;
    }
  }

  return false;
}

function validateApiMutationCsrf(request) {
  const pathname = String(request.nextUrl.pathname || "");
  const method = String(request.method || "").toUpperCase();
  if (!isApiMutationRequest(pathname, method)) {
    return null;
  }

  if (isCsrfExemptPath(pathname)) {
    return null;
  }

  const sessionCookie = String(request.cookies.get(SESSION_COOKIE_NAME)?.value || "").trim();
  if (!sessionCookie) {
    return null;
  }

  const trustedOrigins = collectTrustedOrigins(request);
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  if (origin) {
    if (!isTrustedRequestOrigin(origin, trustedOrigins)) {
      return NextResponse.json(
        { message: "Permintaan tidak valid (origin mismatch)." },
        { status: 403 }
      );
    }
  } else if (referer && !isTrustedRequestOrigin(referer, trustedOrigins)) {
    return NextResponse.json(
      { message: "Permintaan tidak valid (referer mismatch)." },
      { status: 403 }
    );
  }

  const csrfCookie = String(request.cookies.get(CSRF_COOKIE_NAME)?.value || "").trim();
  const csrfHeader = String(request.headers.get(CSRF_HEADER_NAME) || "").trim();

  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return NextResponse.json(
      { message: "Permintaan ditolak karena verifikasi keamanan CSRF gagal." },
      { status: 403 }
    );
  }

  return null;
}

export async function proxy(request) {
  const { pathname, searchParams } = request.nextUrl;
  const nextActionId = String(request.headers.get(SERVER_ACTION_HEADER) || "").trim();

  // 1. Loop recovery check (MOST IMPORTANT for preventing ERR_TOO_MANY_REDIRECTS)
  if (searchParams.has("_lr") || searchParams.has("_https")) {
    return NextResponse.next();
  }

  // 2. HTTPS enforcement
  const isAlreadyHttps = isHttpsRequest(request);
  if (!isAlreadyHttps && !isLocalHostname(request.nextUrl.hostname)) {
    const httpsUrl = request.nextUrl.clone();
    httpsUrl.protocol = "https:";
    httpsUrl.searchParams.set("_https", "1");
    return NextResponse.redirect(httpsUrl, 308);
  }

  // 3. Block Next.js Server Actions (if applicable)
  if (nextActionId) {
    const response = NextResponse.json(
      {
        error:
          "Request sudah kadaluarsa atau tidak valid. Silakan refresh halaman (Ctrl+F5), lalu coba lagi."
      },
      { status: 409 }
    );
    markNoStore(response);
    return response;
  }

  // 4. CSRF Validation
  const csrfValidationResponse = validateApiMutationCsrf(request);
  if (csrfValidationResponse) {
    markNoStore(csrfValidationResponse);
    return csrfValidationResponse;
  }

  // 5. Bypass static files and API
  if (shouldBypass(pathname)) {
    return NextResponse.next();
  }

  const { localeFromPath, normalizedPath } = resolveLocalizedPath(pathname);
  const preferredLocale = resolveLocaleFromRequest(request);
  const maintenanceEnabled = await resolveMaintenanceMode(request);

  // 6. Maintenance mode
  if (maintenanceEnabled && !canBypassMaintenance(normalizedPath)) {
    const locale = localeFromPath || preferredLocale;
    const maintenanceUrl = request.nextUrl.clone();
    maintenanceUrl.pathname = "/503";
    maintenanceUrl.searchParams.set("_lr", "1");

    const response = NextResponse.rewrite(maintenanceUrl, { status: 503 });
    response.headers.set("x-maintenance-mode", "enabled");
    markNoStore(response);
    setLanguageCookie(response, locale);
    return response;
  }

  // 7. Locale logic
  // Case A: Path already has locale -> rewrite directly and align cookie to that locale.
  // This avoids redirect ping-pong between locale path and cookie preference.
  if (localeFromPath) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = normalizedPath;
    rewriteUrl.searchParams.set("_lr", "1");

    const response = NextResponse.rewrite(rewriteUrl);
    setLanguageCookie(response, localeFromPath);
    return response;
  }

  // Case B: Status pages bypass
  if (STATUS_PAGE_REGEX.test(normalizedPath)) {
    const response = NextResponse.next();
    if (normalizedPath === "/503") {
      markNoStore(response);
    }
    setLanguageCookie(response, preferredLocale);
    return response;
  }

  // Case C: Path has NO locale -> Redirect to the localized version
  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = pathname === "/" ? `/${preferredLocale}` : `/${preferredLocale}${pathname}`;

  if (redirectUrl.pathname !== pathname) {
    const response = NextResponse.redirect(redirectUrl, 307);
    setLanguageCookie(response, preferredLocale);
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/:path*"]
};
