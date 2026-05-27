import { NextResponse } from "next/server";
import {
  TURNSTILE_COOKIE_NAME,
  createTurnstileAccessCookieValue,
  getTurnstileCookieMaxAgeSeconds,
  isTurnstileEnabled,
  verifyTurnstileToken
} from "@/lib/turnstile";

function securityJson(payload, init) {
  const response = NextResponse.json(payload, init);
  response.headers.set("cache-control", "no-store");
  return response;
}

function firstHeaderToken(request, headerName) {
  return String(request.headers.get(headerName) || "")
    .split(",")[0]
    .trim();
}

function getClientIp(request) {
  return (
    firstHeaderToken(request, "cf-connecting-ip") ||
    firstHeaderToken(request, "x-real-ip") ||
    firstHeaderToken(request, "x-forwarded-for") ||
    ""
  );
}

export async function POST(request) {
  let payload;

  try {
    payload = await request.json();
  } catch {
    return securityJson({ success: false, message: "Payload verifikasi tidak valid." }, { status: 400 });
  }

  if (!isTurnstileEnabled()) {
    return securityJson(
      {
        success: false,
        message: "Cloudflare Turnstile belum dikonfigurasi."
      },
      { status: 503 }
    );
  }

  const token = String(payload?.token || "").trim();
  const verification = await verifyTurnstileToken(token, getClientIp(request));
  if (!verification.success) {
    return securityJson(
      {
        success: false,
        message: verification.message || "Verifikasi keamanan gagal.",
        errors: verification.errors || []
      },
      { status: 400 }
    );
  }

  const maxAge = getTurnstileCookieMaxAgeSeconds();
  let cookieValue;

  try {
    cookieValue = await createTurnstileAccessCookieValue({
      userAgent: request.headers.get("user-agent") || "",
      maxAgeSeconds: maxAge
    });
  } catch (error) {
    console.error("[TURNSTILE] Failed to create verification cookie:", error?.message || error);
    return securityJson(
      {
        success: false,
        message: "Cookie verifikasi keamanan gagal dibuat."
      },
      { status: 500 }
    );
  }

  const response = securityJson({
    success: true,
    message: "Verifikasi keamanan berhasil."
  });

  response.cookies.set(TURNSTILE_COOKIE_NAME, cookieValue, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge
  });

  return response;
}
