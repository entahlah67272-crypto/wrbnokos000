import { getConfiguredSiteUrl, getConfiguredSsoUrl, isLikelyPreviewHostname, isLocalHostname } from "@/lib/site-url";

function normalizeIntent(value) {
  return value === "register" ? "register" : "login";
}

function resolveRuntimeLocation(runtimeLocation) {
  if (runtimeLocation) {
    return runtimeLocation;
  }

  if (typeof window !== "undefined") {
    return window.location;
  }

  return null;
}

function toSafePath(pathname = "/") {
  return String(pathname || "/").startsWith("/") ? String(pathname || "/") : `/${String(pathname || "/")}`;
}

export function resolveSsoHubUrl(intent, runtimeLocation) {
  const normalizedIntent = normalizeIntent(intent);
  const location = resolveRuntimeLocation(runtimeLocation);

  if (location) {
    const hostname = String(location.hostname || "").trim().toLowerCase();
    if (hostname.startsWith("sso.")) {
      return `/${normalizedIntent}`;
    }

    if (isLocalHostname(hostname) || isLikelyPreviewHostname(hostname)) {
      return `/sso/${normalizedIntent}`;
    }
  }

  const configuredSsoUrl = getConfiguredSsoUrl();
  if (configuredSsoUrl) {
    return new URL(`/${normalizedIntent}`, `${configuredSsoUrl}/`).toString();
  }

  return `/sso/${normalizedIntent}`;
}

export function resolvePrimarySiteUrl(pathname = "/", runtimeLocation) {
  const safePath = toSafePath(pathname);
  const location = resolveRuntimeLocation(runtimeLocation);

  if (location) {
    const hostname = String(location.hostname || "").trim().toLowerCase();
    if (hostname.startsWith("sso.")) {
      const primaryHostname = hostname.slice(4);
      const primaryHost = location.port ? `${primaryHostname}:${location.port}` : primaryHostname;
      return new URL(safePath, `${location.protocol}//${primaryHost}/`).toString();
    }

    if (isLocalHostname(hostname) || isLikelyPreviewHostname(hostname)) {
      return new URL(safePath, `${location.origin}/`).toString();
    }
  }

  return new URL(safePath, `${getConfiguredSiteUrl()}/`).toString();
}

export function resolveSocialAuthStartUrl(provider, intent, runtimeLocation) {
  const normalizedProvider = provider === "github" ? "github" : "google";
  const baseUrl = resolvePrimarySiteUrl(`/api/auth/${normalizedProvider}`, runtimeLocation);
  const url = new URL(baseUrl);
  url.searchParams.set("intent", normalizeIntent(intent));
  url.searchParams.set("entry", "sso");
  return url.toString();
}
