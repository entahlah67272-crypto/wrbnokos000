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
  const raw = pickFirstHeaderValue(value)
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
    const { email } = await request.json(); // Email is optional for discoverable credentials
    const db = await readDb();
    
    let allowCredentials = [];
    let userToAuth = null;

    if (email) {
      userToAuth = db.users.find(u => u.email?.toLowerCase() === email.toLowerCase());
      
      // Check if user exists
      if (!userToAuth) {
        console.warn("[WEBAUTHN] Login Options: User not found", email);
        return NextResponse.json({ 
          message: "Pengguna tidak ditemukan.",
          code: "USER_NOT_FOUND",
          fingerprintEnabled: false
        }, { status: 400 });
      }

      // Check if user has fingerprint enabled
      if (!Array.isArray(userToAuth.webauthnCredentials) || userToAuth.webauthnCredentials.length === 0) {
        console.warn("[WEBAUTHN] Login Options: User does not have fingerprint enabled", userToAuth.id);
        return NextResponse.json({ 
          message: "Fingerprint belum diaktifkan untuk akun ini. Silakan gunakan metode login lain atau aktifkan fingerprint di halaman profil.",
          code: "FINGERPRINT_NOT_ENABLED",
          fingerprintEnabled: false,
          email: email
        }, { status: 400 });
      }

      // Extract credentials for authentication
      allowCredentials = userToAuth.webauthnCredentials.map(cred => ({
        id: Buffer.from(cred.credentialID, "base64url"),
        type: "public-key",
        transports: cred.transports,
      }));

      console.log("[WEBAUTHN] Login Options: Found user with fingerprint enabled", userToAuth.id, "- Credential count:", allowCredentials.length);
    }

    const rpID = resolveRpId(request);
    if (!rpID) {
      console.error("[WEBAUTHN] Login Options: Unable to resolve rpID");
      return NextResponse.json({ message: "Konfigurasi WebAuthn belum siap." }, { status: 500 });
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials,
      userVerification: "preferred",
    });

    // We need to store this challenge somewhere to verify it.
    // If we have an email, we can store it with the user.
    // If we DON'T have an email (discoverable), we could store it in a global temporary store or a cookie.
    // Since we are using a JSON file, let's use a "pendingChallenges" collection in db.json for discoverable auth.
    
    await updateDb((db) => {
      if (!db.webauthnPendingChallenges) {
        db.webauthnPendingChallenges = [];
      }
      
      // Clean up old challenges (older than 5 mins)
      const now = Date.now();
      db.webauthnPendingChallenges = db.webauthnPendingChallenges.filter(c => (now - c.createdAt) < 300000);
      
      db.webauthnPendingChallenges.push({
        challenge: options.challenge,
        email: email || null, // track if it was bound to an email
        createdAt: now
      });
    });

    return NextResponse.json(options);
  } catch (error) {
    console.error("WebAuthn Login Options Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}
