function sanitizeUrl(value) {
  return String(value || "").trim();
}

const DEFAULT_SITE_URL = "https://aryanokos.com";
const PREVIEW_HOSTNAME_REGEX = /(^|[.-])(dev|test|staging|preview)([.-]|$)/i;
const PREVIEW_PROVIDER_REGEX = /(vercel\.app|netlify\.app|onrender\.com|railway\.app|pages\.dev|web\.app|firebaseapp\.com)$/i;

export function isLocalHostname(hostname) {
  const normalized = String(hostname || "").trim().toLowerCase();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}

export function isLikelyPreviewHostname(hostname) {
  const normalized = String(hostname || "").trim().toLowerCase();
  if (!normalized || isLocalHostname(normalized)) {
    return false;
  }

  return PREVIEW_HOSTNAME_REGEX.test(normalized) || PREVIEW_PROVIDER_REGEX.test(normalized);
}

export function normalizeAbsoluteUrl(raw) {
  const normalized = sanitizeUrl(raw);
  if (!normalized) {
    return "";
  }

  try {
    const url = new URL(normalized);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "";
    }
    if (url.protocol === "http:" && !isLocalHostname(url.hostname)) {
      url.protocol = "https:";
    }
    return url.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function getSiteUrl() {
  return getConfiguredSiteUrl();
}

export function getConfiguredSiteUrl() {
  const configured = normalizeAbsoluteUrl(process.env.NEXT_PUBLIC_SITE_URL);
  if (!configured) {
    return DEFAULT_SITE_URL;
  }

  try {
    const configuredUrl = new URL(configured);
    const defaultUrl = new URL(DEFAULT_SITE_URL);

    // When a stale preview URL slips into the environment, keep production links
    // anchored to the public domain instead of leaking auth/metadata to dev-test hosts.
    if (
      configuredUrl.hostname !== defaultUrl.hostname &&
      isLikelyPreviewHostname(configuredUrl.hostname) &&
      !isLikelyPreviewHostname(defaultUrl.hostname)
    ) {
      return DEFAULT_SITE_URL;
    }
  } catch {
    return DEFAULT_SITE_URL;
  }

  return configured;
}

export function getConfiguredSsoUrl() {
  const configured = normalizeAbsoluteUrl(process.env.NEXT_PUBLIC_SSO_URL || process.env.SSO_URL);
  if (!configured) {
    return "";
  }

  try {
    const configuredUrl = new URL(configured);
    const siteUrl = new URL(getConfiguredSiteUrl());

    if (
      configuredUrl.hostname !== siteUrl.hostname &&
      isLikelyPreviewHostname(configuredUrl.hostname) &&
      !isLikelyPreviewHostname(siteUrl.hostname)
    ) {
      return "";
    }
  } catch {
    return "";
  }

  return configured;
}

export function getPublicSiteUrl() {
  const configured = getConfiguredSiteUrl();

  try {
    const configuredUrl = new URL(configured);
    if (isLocalHostname(configuredUrl.hostname)) {
      return DEFAULT_SITE_URL;
    }
  } catch {
    return DEFAULT_SITE_URL;
  }

  return configured || DEFAULT_SITE_URL;
}

function getRequestOrigin(requestUrl = "") {
  const normalizedRequest = sanitizeUrl(requestUrl);
  if (!normalizedRequest) {
    return "";
  }

  try {
    const requestOrigin = new URL(normalizedRequest);
    if (requestOrigin.protocol !== "http:" && requestOrigin.protocol !== "https:") {
      return "";
    }
    if (requestOrigin.protocol === "http:" && !isLocalHostname(requestOrigin.hostname)) {
      requestOrigin.protocol = "https:";
    }
    return requestOrigin.origin;
  } catch {
    return "";
  }
}

export function resolveSiteUrl(requestUrl = "") {
  const configured = getConfiguredSiteUrl();
  const requestOrigin = getRequestOrigin(requestUrl);

  if (!requestOrigin) {
    return configured || DEFAULT_SITE_URL;
  }

  try {
    const configuredUrl = new URL(configured);
    const requestOriginUrl = new URL(requestOrigin);

    if (
      configuredUrl.hostname !== requestOriginUrl.hostname &&
      isLikelyPreviewHostname(configuredUrl.hostname) &&
      !isLikelyPreviewHostname(requestOriginUrl.hostname)
    ) {
      return requestOrigin;
    }
  } catch {
    return configured || DEFAULT_SITE_URL;
  }

  return configured;
}

export function toAbsoluteSiteUrl(pathname = "/", requestUrl = "") {
  const safePath = String(pathname || "/");
  return new URL(safePath, `${resolveSiteUrl(requestUrl)}/`).toString();
}

export function toAbsolutePublicSiteUrl(pathname = "/") {
  const safePath = String(pathname || "/");
  return new URL(safePath, `${getPublicSiteUrl()}/`).toString();
}

export function toMetadataBase() {
  const configured = getConfiguredSiteUrl();
  if (!configured) {
    return undefined;
  }

  try {
    return new URL(configured);
  } catch {
    return undefined;
  }
}
