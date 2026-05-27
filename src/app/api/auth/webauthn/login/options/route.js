import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { readDb, updateDb } from "@/lib/db";
import { getConfiguredSiteUrl } from "@/lib/site-url";

function pickFirstHeaderValue(value) {
  return String(value || "")
    .split(",")
    .map((part) => part.trim())
    .find(Boolean) || "";
}

function normalizeHost(value) {
  const headerValue = pickFirstHeaderValue(value);
  if (typeof headerValue !== "string") {
    return "";
  }

  const raw = headerValue
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .trim();

  if (!raw) {
    return "";
  }

  return raw.split(":")[0].toLowerCase();
}

function resolveRpId(request) {
  const forwardedHost = normalizeHost(request.headers.get("x-forwarded-host"));
  const directHost = normalizeHost(request.headers.get("host"));
  const requestHost = forwardedHost || directHost;

  let configuredHost = "";
  try {
    const configuredSiteUrl = getConfiguredSiteUrl();
    configuredHost = new URL(configuredSiteUrl).hostname.toLowerCase();
  } catch {
    configuredHost = "";
  }

  if (configuredHost && requestHost) {
    if (requestHost === configuredHost || requestHost.endsWith(`.${configuredHost}`)) {
      return configuredHost;
    }
  }

  return requestHost || configuredHost || "";
}

export async function POST(request) {
  try {
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    
    const email = body.email ? String(body.email).trim() : null;
    const db = await readDb();
    
    let allowCredentials = [];
    let userToAuth = null;

    if (email) {
      userToAuth = db.users.find(u => u.email?.toLowerCase() === email.toLowerCase());
      
      if (!userToAuth) {
        console.warn("[WEBAUTHN] Login Options: User not found", email);
        return NextResponse.json({ 
          message: "Pengguna tidak ditemukan.",
          code: "USER_NOT_FOUND",
          fingerprintEnabled: false
        }, { status: 400 });
      }

      if (!Array.isArray(userToAuth.webauthnCredentials) || userToAuth.webauthnCredentials.length === 0) {
        console.warn("[WEBAUTHN] Login Options: User does not have fingerprint enabled", userToAuth.id);
        return NextResponse.json({ 
          message: "Fingerprint belum diaktifkan.",
          code: "FINGERPRINT_NOT_ENABLED",
          fingerprintEnabled: false,
          email: email
        }, { status: 400 });
      }

      allowCredentials = userToAuth.webauthnCredentials
        .filter(cred => cred && cred.credentialID)
        .map(cred => ({
          id: String(cred.credentialID),
          type: "public-key",
          transports: Array.isArray(cred.transports) ? cred.transports : undefined,
        }));
    }

    const rpID = resolveRpId(request);
    if (!rpID) {
      console.error("[WEBAUTHN] Login Options: Unable to resolve rpID");
      return NextResponse.json({ message: "Konfigurasi server tidak valid." }, { status: 500 });
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials,
      userVerification: "preferred",
    });

    // SimpleWebAuthn v9+: options.challenge is already a base64url string
    const challengeStr = typeof options.challenge === "string"
      ? options.challenge
      : Buffer.from(options.challenge).toString("base64url");

    // Ensure allowCredentials ids are base64url strings (not Buffers)
    const normalizedAllowCredentials = (options.allowCredentials || []).map(cred => ({
      ...cred,
      id: typeof cred.id === "string" ? cred.id : Buffer.from(cred.id).toString("base64url")
    }));

    const optionsJSON = {
      ...options,
      challenge: challengeStr,
      allowCredentials: normalizedAllowCredentials
    };

    await updateDb((db) => {
      if (!db.webauthnPendingChallenges) {
        db.webauthnPendingChallenges = [];
      }
      const now = Date.now();
      db.webauthnPendingChallenges = db.webauthnPendingChallenges.filter(c => (now - c.createdAt) < 300000);
      db.webauthnPendingChallenges.push({
        challenge: challengeStr,
        email: email || null,
        createdAt: now
      });
    });

    return NextResponse.json(optionsJSON);
  } catch (error) {
    console.error("WebAuthn Login Options Error:", error);
    return NextResponse.json({ 
      message: "Gagal memproses permintaan login.",
      details: String(error.message || error) 
    }, { status: 500 });
  }
}
