import { NextResponse } from "next/server";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { readDb, updateDb } from "@/lib/db";
import { createSession, rememberLastLoginMethod, setSessionCookie } from "@/lib/auth";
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

export async function POST(request) {
  try {
    const body = await request.json();
    const expectedChallenge = String(body?.expectedChallenge || "").trim();
    if (!expectedChallenge) {
      return NextResponse.json({
        message: "Sesi login fingerprint berakhir. Silakan coba lagi.",
        code: "CHALLENGE_MISSING"
      }, { status: 400 });
    }

    const { rpID, expectedOrigins } = resolveWebAuthnContext(request);
    if (!rpID || expectedOrigins.length === 0) {
      console.error("[WEBAUTHN] Login Verify: Unable to resolve rpID/origin", {
        rpID,
        expectedOrigins
      });
      return NextResponse.json({ message: "Konfigurasi WebAuthn belum siap." }, { status: 500 });
    }

    const db = await readDb();

    if (!db.webauthnPendingChallenges || db.webauthnPendingChallenges.length === 0) {
       return NextResponse.json({ message: "No pending challenges" }, { status: 400 });
    }

    const storedChallenge = db.webauthnPendingChallenges.find(
      (challengeItem) => String(challengeItem.challenge || "") === expectedChallenge
    );

    if (!storedChallenge) {
      return NextResponse.json({ message: "Invalid or expired challenge" }, { status: 400 });
    }

    // Now find the user record for this credential
    let userRecord = null;
    let dbCredential = null;

    for (const user of db.users) {
      if (Array.isArray(user.webauthnCredentials)) {
        const cred = user.webauthnCredentials.find(c => c.credentialID === body.id);
        if (cred) {
          userRecord = user;
          dbCredential = cred;
          break;
        }
      }
    }

    if (!userRecord) {
      console.error("[WEBAUTHN] Login Verify: User not found");
      return NextResponse.json({ 
        message: "Pengguna tidak ditemukan.",
        code: "USER_NOT_FOUND"
      }, { status: 400 });
    }

    // Check if user has fingerprint enabled
    if (!Array.isArray(userRecord.webauthnCredentials) || userRecord.webauthnCredentials.length === 0) {
      console.warn("[WEBAUTHN] Login Verify: User does not have fingerprint enabled", userRecord.id);
      return NextResponse.json({ 
        message: "Fingerprint belum diaktifkan untuk akun ini. Silakan gunakan metode login lain.",
        code: "FINGERPRINT_NOT_ENABLED"
      }, { status: 400 });
    }

    if (!dbCredential) {
      console.error("[WEBAUTHN] Login Verify: Credential not found");
      return NextResponse.json({ 
        message: "Kredensial tidak ditemukan.",
        code: "CREDENTIAL_NOT_FOUND"
      }, { status: 400 });
    }

    console.log("[WEBAUTHN] Login Verify: Verifying authentication for user", userRecord.id);
    const credentialCounter = Number.isFinite(Number(dbCredential.counter))
      ? Number(dbCredential.counter)
      : 0;

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: body,
        expectedChallenge,
        expectedOrigin: expectedOrigins.length === 1 ? expectedOrigins[0] : expectedOrigins,
        expectedRPID: rpID,
        credential: {
          id: String(dbCredential.credentialID),
          publicKey: Buffer.from(String(dbCredential.credentialPublicKey || ""), "base64url"),
          counter: credentialCounter,
          transports: Array.isArray(dbCredential.transports) ? dbCredential.transports : [],
        },
        requireUserVerification: false,
      });
      console.log("[WEBAUTHN] Authentication verification successful:", {
        authenticationInfoKeys: Object.keys(verification.authenticationInfo || {}),
        newCounter: verification.authenticationInfo?.newCounter
      });
    } catch (verifyError) {
      console.error("[WEBAUTHN] verifyAuthenticationResponse failed:", {
        error: verifyError.message,
        code: verifyError.code,
        stack: verifyError.stack
      });
      console.error("[WEBAUTHN] Login Verify request details:", {
        expectedOrigins,
        rpID,
        credentialId: body?.id
      });
      return NextResponse.json({
        message: "Verification gagal. Silakan coba lagi atau gunakan metode login lain.",
        code: "WEBAUTHN_VERIFY_FAILED"
      }, { status: 400 });
    }

    if (verification.verified) {
      const { authenticationInfo } = verification;
      
      if (!authenticationInfo || authenticationInfo.newCounter === undefined) {
        console.error("[WEBAUTHN] Missing authenticationInfo or newCounter:", {
          authenticationInfoKeys: Object.keys(authenticationInfo || {}),
          newCounter: authenticationInfo?.newCounter
        });
        return NextResponse.json({ 
          message: "Login gagal: data autentikasi tidak lengkap.",
          code: "MISSING_AUTH_DATA"
        }, { status: 400 });
      }

      const { newCounter } = authenticationInfo;
      const verifiedCredentialId = String(authenticationInfo.credentialID || body.id || "").trim();
      const bodyCredentialId = String(body.id || "").trim();

      // Update counter and session
      await updateDb((db) => {
        const u = db.users.find(u => u.id === userRecord.id);
        if (u && Array.isArray(u.webauthnCredentials)) {
          const cred = u.webauthnCredentials.find((item) => {
            const id = String(item.credentialID || "");
            return id === verifiedCredentialId || id === bodyCredentialId;
          });
          if (cred) {
            cred.counter = newCounter;
          }
        }
        
        // Remove the challenge
        db.webauthnPendingChallenges = db.webauthnPendingChallenges.filter(c => c.challenge !== expectedChallenge);
      });

      const { token, expiresAt } = await createSession(userRecord.id, {
        ip: request.headers.get("x-forwarded-for") || "127.0.0.1",
        userAgent: request.headers.get("user-agent") || "unknown",
        provider: "fingerprint",
      });

      const response = NextResponse.json({ verified: true, user: { id: userRecord.id, name: userRecord.name, email: userRecord.email, role: userRecord.role } });
      setSessionCookie(response, token, expiresAt);
      rememberLastLoginMethod(response, userRecord, "fingerprint");

      return response;
    } else {
      return NextResponse.json({ verified: false, message: "Verification failed" }, { status: 400 });
    }
  } catch (error) {
    console.error("WebAuthn Login Verify Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}
