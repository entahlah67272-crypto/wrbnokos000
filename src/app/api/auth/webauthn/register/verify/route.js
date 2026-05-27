import { NextResponse } from "next/server";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { getAuthContext } from "@/lib/auth";
import { updateDb } from "@/lib/db";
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

function normalizeProtocol(value) {
  const normalized = pickFirstHeaderValue(value).toLowerCase();
  return normalized === "http" || normalized === "https" ? normalized : "";
}

function resolveWebAuthnContext(request) {
  const forwardedHost = normalizeHost(request.headers.get("x-forwarded-host"));
  const directHost = normalizeHost(request.headers.get("host"));
  const requestHost = forwardedHost || directHost;

  let configuredOrigin = "";
  let configuredHost = "";
  try {
    const configuredSiteUrl = getConfiguredSiteUrl();
    const configured = new URL(configuredSiteUrl);
    configuredOrigin = configured.origin;
    configuredHost = configured.hostname.toLowerCase();
  } catch {
    configuredOrigin = "";
    configuredHost = "";
  }

  const resolvedRpID =
    configuredHost && requestHost && (requestHost === configuredHost || requestHost.endsWith(`.${configuredHost}`))
      ? configuredHost
      : (requestHost || configuredHost);
  const protocol =
    normalizeProtocol(request.headers.get("x-forwarded-proto")) ||
    (request.nextUrl?.protocol ? request.nextUrl.protocol.replace(":", "") : "") ||
    (configuredOrigin ? new URL(configuredOrigin).protocol.replace(":", "") : "") ||
    "https";

  const origins = new Set();
  if (request.nextUrl?.origin) origins.add(request.nextUrl.origin);
  if (configuredOrigin) origins.add(configuredOrigin);
  if (resolvedRpID) origins.add(`${protocol}://${resolvedRpID}`);
  if (directHost) origins.add(`${protocol}://${directHost}`);
  if (forwardedHost) origins.add(`${protocol}://${forwardedHost}`);

  return {
    rpID: resolvedRpID,
    expectedOrigins: Array.from(origins).filter(Boolean)
  };
}

function toBase64Url(value) {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (Buffer.isBuffer(value)) {
    return value.toString("base64url");
  }

  return Buffer.from(value).toString("base64url");
}

export async function POST(request) {
  try {
    const { userRecord, isSuspended } = await getAuthContext();

    if (!userRecord || isSuspended) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    if (!userRecord.currentWebAuthnChallenge) {
      console.warn("[WEBAUTHN] Register Verify: No challenge found for user", userRecord.id, "- Might have already been used or expired");
      return NextResponse.json({ 
        message: "Sesi registrasi Anda telah berakhir. Silakan muat ulang halaman dan coba lagi." 
      }, { status: 400 });
    }

    const body = await request.json();
    const expectedChallenge = String(userRecord.currentWebAuthnChallenge || "").trim();
    if (!expectedChallenge) {
      console.warn("[WEBAUTHN] Register Verify: Empty challenge for user", userRecord.id);
      return NextResponse.json({
        message: "Sesi registrasi Anda telah berakhir. Silakan muat ulang halaman dan coba lagi."
      }, { status: 400 });
    }

    const { rpID, expectedOrigins } = resolveWebAuthnContext(request);
    if (!rpID || expectedOrigins.length === 0) {
      console.error("[WEBAUTHN] Register Verify: Unable to resolve rpID/origin", {
        rpID,
        expectedOrigins
      });
      return NextResponse.json({
        message: "Konfigurasi WebAuthn belum siap. Silakan coba lagi beberapa saat."
      }, { status: 500 });
    }

    console.log("[WEBAUTHN] Register Verify: Verifying registration for user", userRecord.id);
    console.log("[WEBAUTHN] Register Verify: Challenge type:", typeof expectedChallenge, "Length:", expectedChallenge.length);
    console.log("[WEBAUTHN] Register Verify: Request body keys:", Object.keys(body));
    console.log("[WEBAUTHN] Register Verify: User has", Array.isArray(userRecord.webauthnCredentials) ? userRecord.webauthnCredentials.length : 0, "existing fingerprint credentials");

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body,
        expectedChallenge,
        expectedOrigin: expectedOrigins.length === 1 ? expectedOrigins[0] : expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: false,
      });
      console.log("[WEBAUTHN] Registration verification successful:", { 
        verified: verification.verified,
        registrationInfoKeys: Object.keys(verification.registrationInfo || {}),
        counter: verification.registrationInfo?.counter
      });
    } catch (verifyError) {
      console.error("[WEBAUTHN] verifyRegistrationResponse failed:", {
        error: verifyError.message,
        code: verifyError.code,
        stack: verifyError.stack
      });
      console.error("[WEBAUTHN] Request details:", {
        expectedOrigins,
        rpID,
        challengeLength: String(expectedChallenge).length,
        responseKeys: Object.keys(body)
      });
      return NextResponse.json({ 
        message: "Verification gagal. Silakan refresh halaman dan coba lagi.",
        code: "WEBAUTHN_VERIFY_FAILED"
      }, { status: 400 });
    }

    if (verification.verified) {
      const { registrationInfo } = verification;
      const registrationCredential = registrationInfo?.credential || null;
      const rawCredentialID = registrationInfo?.credentialID || registrationCredential?.id;
      const rawCredentialPublicKey =
        registrationInfo?.credentialPublicKey || registrationCredential?.publicKey;
      const counter =
        registrationInfo?.counter ??
        registrationCredential?.counter ??
        0;
      
      if (!registrationInfo || !rawCredentialID || !rawCredentialPublicKey) {
        console.error("[WEBAUTHN] Missing credentialID or credentialPublicKey in registrationInfo:", {
          registrationInfoKeys: Object.keys(registrationInfo || {}),
          credentialIDExists: !!rawCredentialID,
          credentialPublicKeyExists: !!rawCredentialPublicKey,
          counter
        });
        return NextResponse.json({ 
          message: "Pendaftaran gagal: data kredensial tidak lengkap.",
          code: "MISSING_CREDENTIAL_DATA"
        }, { status: 400 });
      }

      // Extract transports from the client response, fallback to empty array
      const transports = Array.isArray(body.response?.transports)
        ? body.response.transports
        : Array.isArray(registrationCredential?.transports)
          ? registrationCredential.transports
          : [];

      const newCredential = {
        credentialID: toBase64Url(rawCredentialID),
        credentialPublicKey: toBase64Url(rawCredentialPublicKey),
        counter: Number.isFinite(Number(counter)) ? Number(counter) : 0,
        transports,
        createdAt: new Date().toISOString(),
      };

      await updateDb((db) => {
        const dbUser = db.users.find((u) => u.id === userRecord.id);
        if (dbUser) {
          if (!Array.isArray(dbUser.webauthnCredentials)) {
            dbUser.webauthnCredentials = [];
          }
          dbUser.webauthnCredentials.push(newCredential);
          dbUser.currentWebAuthnChallenge = null;
        }
      });

      return NextResponse.json({ verified: true });
    } else {
      console.warn("[WEBAUTHN] Registration not verified:", verification);
      return NextResponse.json({ verified: false, message: "Verification failed" }, { status: 400 });
    }
  } catch (error) {
    console.error("WebAuthn Register Verify Error (500):", error, error.stack);
    return NextResponse.json({ 
      message: "Internal Server Error",
      error: error.message
    }, { status: 500 });
  }
}
