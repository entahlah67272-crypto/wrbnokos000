import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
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

export async function GET(request) {
  try {
    const { userRecord, isSuspended } = await getAuthContext();

    if (!userRecord || isSuspended) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const existingCredentials = Array.isArray(userRecord.webauthnCredentials)
      ? userRecord.webauthnCredentials
      : [];
    const alreadyEnabled = existingCredentials.length > 0;

    if (alreadyEnabled) {
      console.warn(
        "[WEBAUTHN] Register Options: User already has fingerprint enabled",
        userRecord.id,
        "- Credential count:",
        existingCredentials.length
      );
    }

    const rpID = resolveRpId(request);
    if (!rpID) {
      console.error("[WEBAUTHN] Register Options: Unable to resolve rpID");
      return NextResponse.json({ message: "Konfigurasi WebAuthn belum siap." }, { status: 500 });
    }

    const rpName = "ARYANOKOS";

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userID: new TextEncoder().encode(userRecord.id),
      userName: userRecord.email,
      excludeCredentials: existingCredentials
        .filter((cred) => cred?.credentialID)
        .map((cred) => ({
          id: String(cred.credentialID),
          transports: Array.isArray(cred.transports) ? cred.transports : undefined
        })),
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
        authenticatorAttachment: "platform", // Typically for fingerprints/faceid
      },
    });

    // SimpleWebAuthn v9+: challenge and ids are already base64url strings
    const challengeStr = typeof options.challenge === "string"
      ? options.challenge
      : Buffer.from(options.challenge).toString("base64url");

    const optionsJSON = {
      ...options,
      challenge: challengeStr,
      user: {
        ...options.user,
        id: typeof options.user.id === "string"
          ? options.user.id
          : Buffer.from(options.user.id).toString("base64url")
      },
      excludeCredentials: (options.excludeCredentials || []).map(cred => ({
        ...cred,
        id: typeof cred.id === "string" ? cred.id : Buffer.from(cred.id).toString("base64url")
      }))
    };

    // Store challenge to verify later
    await updateDb((db) => {
      const dbUser = db.users.find((u) => u.id === userRecord.id);
      if (dbUser) {
        dbUser.currentWebAuthnChallenge = challengeStr;
      }
    });

    return NextResponse.json({
      ...optionsJSON,
      alreadyEnabled,
      credentialCount: existingCredentials.length
    });
  } catch (error) {
    console.error("WebAuthn Register Options Error:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}
