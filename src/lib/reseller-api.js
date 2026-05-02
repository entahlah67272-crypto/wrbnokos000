import { NextResponse } from "next/server";
import { readDb, updateDb } from "@/lib/db";
import { generateId } from "@/lib/security";
import { getSiteSettingsFromDb } from "@/lib/site-settings";
import {
  findMatchingApiKeyRecord,
  hasResellerRole,
  isSuspendedUser,
  normalizeIpAddress,
  resolveApiKeyFromRequest
} from "@/lib/reseller";

function text(value) {
  return String(value || "").trim();
}

function resolveRequestIp(request) {
  const headersToCheck = [
    "cf-connecting-ip",
    "x-real-ip",
    "x-client-ip",
    "x-forwarded-for"
  ];

  for (const headerName of headersToCheck) {
    const raw = text(request.headers.get(headerName));
    if (!raw) {
      continue;
    }

    const first = raw.split(",")[0];
    const normalized = normalizeIpAddress(first);
    if (normalized) {
      return normalized;
    }
  }

  return "";
}

function isIpAllowed(ip, allowedIps) {
  const normalizedIp = normalizeIpAddress(ip);
  const whitelist = Array.isArray(allowedIps) ? allowedIps.map((item) => normalizeIpAddress(item)).filter(Boolean) : [];
  if (whitelist.length === 0) {
    return true;
  }

  if (!normalizedIp) {
    return false;
  }

  if (whitelist.includes("*")) {
    return true;
  }

  return whitelist.includes(normalizedIp);
}

export async function requireResellerApiAuth(request) {
  const apiKey = resolveApiKeyFromRequest(request);
  if (!apiKey) {
    return {
      error: NextResponse.json(
        { message: "API key tidak ditemukan. Gunakan header x-api-key." },
        { status: 401 }
      )
    };
  }

  const db = await readDb();
  const matchedKey = findMatchingApiKeyRecord(db, apiKey);
  if (!matchedKey) {
    return {
      error: NextResponse.json({ message: "API key tidak valid." }, { status: 401 })
    };
  }

  const userRecord = Array.isArray(db.users)
    ? db.users.find((item) => String(item?.id || "") === matchedKey.userId)
    : null;
  if (!userRecord) {
    return {
      error: NextResponse.json({ message: "Pemilik API key tidak ditemukan." }, { status: 401 })
    };
  }

  if (!hasResellerRole(userRecord) || isSuspendedUser(userRecord)) {
    return {
      error: NextResponse.json({ message: "Akses reseller ditolak." }, { status: 403 })
    };
  }

  const requesterIp = resolveRequestIp(request);
  if (!isIpAllowed(requesterIp, matchedKey.allowedIps)) {
    return {
      error: NextResponse.json(
        {
          message: "IP request tidak diizinkan untuk API key ini.",
          ip: requesterIp || "unknown"
        },
        { status: 403 }
      )
    };
  }

  try {
    const now = new Date().toISOString();
    const url = new URL(request.url);
    const method = text(request.method).toUpperCase() || "GET";
    const userAgent = text(request.headers.get("user-agent")) || "unknown";
    const requestLog = {
      id: generateId("rlog"),
      userId: userRecord.id,
      apiKeyId: matchedKey.id,
      keyPrefix: matchedKey.keyPrefix,
      ip: requesterIp,
      method,
      path: text(url.pathname),
      query: text(url.search),
      userAgent,
      createdAt: now
    };

    await updateDb((nextDb) => {
      if (!Array.isArray(nextDb.apiRequestLogs)) {
        nextDb.apiRequestLogs = [];
      }

      nextDb.apiRequestLogs.unshift(requestLog);
      if (nextDb.apiRequestLogs.length > 10000) {
        nextDb.apiRequestLogs = nextDb.apiRequestLogs.slice(0, 10000);
      }

      if (Array.isArray(nextDb.apiKeys)) {
        const keyRecord = nextDb.apiKeys.find((item) => String(item?.id || "") === matchedKey.id);
        if (keyRecord) {
          keyRecord.lastUsedAt = now;
        }
      }
    });
  } catch {
    // Logging should not block API access.
  }

  return {
    db,
    userRecord,
    apiKeyRecord: {
      ...matchedKey,
      requesterIp
    },
    siteSettings: getSiteSettingsFromDb(db)
  };
}
