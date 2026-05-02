function firstHeaderValue(headers, name) {
  return String(headers?.get?.(name) || "")
    .split(",")[0]
    .trim();
}

function cleanMetadataValue(value, maxLength = 260) {
  const normalized = String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return "";
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 3)}...`;
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function normalizeRequestMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") {
    return null;
  }

  const ip = cleanMetadataValue(metadata.ip || metadata.clientIp || metadata.ipAddress, 120);
  const userAgent = cleanMetadataValue(metadata.userAgent || metadata.useragent || metadata.ua, 260);

  if (!ip && !userAgent) {
    return null;
  }

  return {
    ip: ip || "unknown",
    userAgent: userAgent || "unknown"
  };
}

export function getRequestMetadata(request, overrides = {}) {
  const headers = request?.headers || request;
  const ip =
    overrides.ip ||
    firstHeaderValue(headers, "cf-connecting-ip") ||
    firstHeaderValue(headers, "x-real-ip") ||
    firstHeaderValue(headers, "x-forwarded-for") ||
    "";
  const userAgent = overrides.userAgent || firstHeaderValue(headers, "user-agent") || "";

  return normalizeRequestMetadata({
    ip,
    userAgent
  });
}

export function buildRequestMetadataEmailHtml(metadata, labels = {}) {
  const info = normalizeRequestMetadata(metadata);
  if (!info) {
    return "";
  }

  const title = escapeHtml(labels.title || "Request Info");
  const ipLabel = escapeHtml(labels.ipLabel || "IP");
  const userAgentLabel = escapeHtml(labels.userAgentLabel || "User-Agent");

  return `
    <div style="margin: 22px 0; padding: 16px; background: #f8fafc; border: 1px solid #dbeafe; border-radius: 12px; color: #334155; font-size: 13px; line-height: 1.6;">
      <p style="margin: 0 0 10px; color: #1e3a8a; font-weight: 800;">${title}</p>
      <p style="margin: 0;"><strong>${ipLabel}:</strong> ${escapeHtml(info.ip)}</p>
      <p style="margin: 8px 0 0; word-break: break-word;"><strong>${userAgentLabel}:</strong> ${escapeHtml(info.userAgent)}</p>
    </div>
  `;
}

export function formatRequestMetadataText(metadata, labels = {}) {
  const info = normalizeRequestMetadata(metadata);
  if (!info) {
    return "";
  }

  const title = labels.title || "Informasi Request";
  const ipLabel = labels.ipLabel || "IP";
  const userAgentLabel = labels.userAgentLabel || "User-Agent";

  return [title, `${ipLabel}: ${info.ip}`, `${userAgentLabel}: ${info.userAgent}`].join("\n");
}
