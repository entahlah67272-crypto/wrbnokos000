const PROVIDER_TO_SERVER_LABEL = [
  [/server\s*1\s*otpcepat/gi, "Server 1"],
  [/otpcepat/gi, "Server 1"],
  [/jasaotp/gi, "Server 2"],
  [/oceansim(?:\s+main)?/gi, "Server 3"],
  [/ruangotp(?:\s+id|\s+indonesia)?/gi, "Server 4"],
  [/rumahotp/gi, "Server 5"]
];

export function sanitizeNotificationText(message) {
  let output = String(message || "");
  PROVIDER_TO_SERVER_LABEL.forEach(([pattern, replacement]) => {
    output = output.replace(pattern, replacement);
  });

  return output
    .replace(/\bprovider\s+server\b/gi, "Server")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function toSourceLabel(source) {
  const normalized = String(source || "").trim().toLowerCase();
  if (!normalized) {
    return "";
  }

  if (normalized === "oceansim") {
    return "Server 3";
  }

  if (normalized === "otpcepat") {
    return "Server 1";
  }

  if (normalized === "jasaotp") {
    return "Server 2";
  }

  if (normalized === "ruangotpindo") {
    return "Server 4";
  }

  if (normalized === "rumahotp") {
    return "Server 5";
  }

  if (normalized === "pakasir") {
    return "Pakasir";
  }

  return sanitizeNotificationText(normalized[0].toUpperCase() + normalized.slice(1));
}

export function formatApiErrorMessage(payload, fallbackMessage) {
  const data = payload && typeof payload === "object" ? payload : {};
  const baseMessage = sanitizeNotificationText(String(data.message || data.error || fallbackMessage || "Terjadi kesalahan."));
  const sourceLabel = toSourceLabel(data.source);
  if (!sourceLabel) {
    return baseMessage;
  }

  const normalizedBase = baseMessage.toLowerCase();
  if (normalizedBase.startsWith(`${sourceLabel.toLowerCase()}:`)) {
    return baseMessage;
  }

  return `${sourceLabel}: ${baseMessage}`;
}

export async function parseJsonResponse(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
