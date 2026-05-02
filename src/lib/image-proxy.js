/**
 * Build a proxy URL for images to avoid CORS and Mixed Content issues.
 * @param {string} url - The original remote image URL.
 * @returns {string} The local proxy URL.
 */
export function getProxyImageUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) {
    return "";
  }

  // Already local or absolute path
  if (raw.startsWith("/") || raw.startsWith("data:") || raw.startsWith("./") || raw.startsWith("../")) {
    return raw;
  }

  // Avoid double proxying
  if (raw.includes("/api/image?url=")) {
    return raw;
  }

  try {
    // Basic URL validation
    new URL(raw);
    
    // If remote asset server is configured, use its smart proxy
    const assetServerUrl = process.env.NEXT_PUBLIC_ASSET_SERVER_URL;
    if (assetServerUrl && assetServerUrl.includes("assets.aryanokos.com")) {
      return `${assetServerUrl}/api/proxy?url=${encodeURIComponent(raw)}`;
    }

    // Fallback to local proxy
    return `/api/image?url=${encodeURIComponent(raw)}`;
  } catch {
    return raw;
  }
}
