import { NextResponse } from "next/server";
import { getAuthContext, resolveSessionTokenFromCookieValue } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { sanitizePurchaseForUser } from "@/lib/purchase-status";
import { cookies } from "next/headers";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/lib/csrf-config";
import {
  consumeAuthRateLimit,
  getAuthRateLimitKey,
  getClientIpFromRequest
} from "@/lib/auth-rate-limit";

const ALLOWED_ORIGINS = (process.env.NEXT_PUBLIC_SITE_URL || "").trim();
const ALLOWED_PATCH_FIELDS = new Set(["name", "language", "avatarUrl"]);

function text(value) {
  return String(value || "").trim();
}

async function resolveAuthFromRequest(request) {
  const cookieAuth = await getAuthContext();
  if (cookieAuth.user || cookieAuth.token) return cookieAuth;

  const authHeader = text(request.headers.get("authorization"));
  if (!authHeader.toLowerCase().startsWith("bearer ")) return cookieAuth;

  const bearerRaw = authHeader.slice(7).trim();
  if (!bearerRaw) return cookieAuth;

  const sessionToken = resolveSessionTokenFromCookieValue(bearerRaw);
  if (!sessionToken) return cookieAuth;

  try {
    const db = await readDb();
    if (!Array.isArray(db.sessions)) return cookieAuth;

    const now = Date.now();
    const session = db.sessions.find((s) => {
      if (!s || s.token !== sessionToken) return false;
      const exp = new Date(s.expiresAt).getTime();
      return Number.isFinite(exp) && exp > now;
    });

    if (!session) return cookieAuth;

    const userRecord = Array.isArray(db.users)
      ? db.users.find((u) => u && u.id === session.userId)
      : null;

    if (!userRecord) return cookieAuth;

    const { sanitizeUser } = await import("@/lib/auth");
    const isSuspended = text(userRecord.status).toLowerCase() === "suspended";

    return {
      token: sessionToken,
      session,
      userRecord,
      isSuspended,
      user: isSuspended ? null : sanitizeUser(userRecord)
    };
  } catch {
    return cookieAuth;
  }
}

function applySecurityHeaders(response) {
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (ALLOWED_ORIGINS) {
    response.headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGINS);
    response.headers.set("Access-Control-Allow-Credentials", "true");
    response.headers.set("Access-Control-Allow-Methods", "GET, PATCH, HEAD, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", `Content-Type, ${CSRF_HEADER_NAME}, Authorization`);
  }
  return response;
}

async function validateCsrf(request) {
  const csrfHeader = text(request.headers.get(CSRF_HEADER_NAME));
  if (!csrfHeader || csrfHeader.length < 32) return false;

  const cookieStore = await cookies();
  const csrfCookie = text(cookieStore.get(CSRF_COOKIE_NAME)?.value);
  if (!csrfCookie || csrfCookie.length < 32) return false;

  const a = Buffer.from(csrfHeader, "utf8");
  const b = Buffer.from(csrfCookie, "utf8");
  if (a.length !== b.length) return false;

  try {
    const { timingSafeEqual } = await import("crypto");
    return timingSafeEqual(a, b);
  } catch {
    return csrfHeader === csrfCookie;
  }
}

const RATE_LIMITS = {
  GET: { limit: 60, windowMs: 60 * 1000 },
  PATCH: { limit: 10, windowMs: 60 * 1000 },
  HEAD: { limit: 120, windowMs: 60 * 1000 }
};

function enforceRateLimit(request, method) {
  const config = RATE_LIMITS[method];
  if (!config) return null;

  const ip = getClientIpFromRequest(request);
  const key = getAuthRateLimitKey(`auth:me:${method.toLowerCase()}`, ip);
  const result = consumeAuthRateLimit(key, config);

  if (result.limited) {
    const response = applySecurityHeaders(
      NextResponse.json(
        { message: "Terlalu banyak permintaan. Coba lagi nanti.", retryAfterSeconds: result.retryAfterSeconds },
        { status: 429 }
      )
    );
    response.headers.set("Retry-After", String(result.retryAfterSeconds));
    return response;
  }

  return null;
}

export async function GET(request) {
  const rateLimitError = enforceRateLimit(request, "GET");
  if (rateLimitError) return rateLimitError;

  try {
    const auth = await resolveAuthFromRequest(request);

    if (auth.isSuspended) {
      return applySecurityHeaders(
        NextResponse.json({ message: "Akun kamu sedang disuspend admin." }, { status: 403 })
      );
    }

    if (!auth.user) {
      const allowGuestSnapshot = text(request.headers.get("x-auth-guest-ok")) === "1";
      const response = allowGuestSnapshot
        ? applySecurityHeaders(NextResponse.json({ user: null, purchases: [], topups: [] }))
        : applySecurityHeaders(NextResponse.json({ message: "Belum login." }, { status: 401 }));

      if (auth.token) {
        const { clearSessionCookie } = await import("@/lib/auth");
        clearSessionCookie(response);
      }
      return response;
    }

    const db = await readDb();

    const purchases = (Array.isArray(db.purchases) ? db.purchases : [])
      .filter((item) => item && typeof item === "object" && item.userId === auth.user.id)
      .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
      .map((item) => sanitizePurchaseForUser(item));

    const topups = (Array.isArray(db.topups) ? db.topups : [])
      .filter((item) => item && typeof item === "object" && item.userId === auth.user.id)
      .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
      .map((item) => ({
        id: item.id,
        amount: item.amount,
        status: item.status,
        createdAt: item.createdAt
      }));

    const responseData = { user: auth.user, purchases, topups };
    const response = applySecurityHeaders(NextResponse.json(responseData));

    if (auth.token) {
      const { updateSessionExpiration, setSessionCookie } = await import("@/lib/auth");
      const newExpiresAt = await updateSessionExpiration(auth.token);
      if (newExpiresAt) {
        const cookieStore = await cookies();
        const currentCsrfToken = text(cookieStore.get(CSRF_COOKIE_NAME)?.value);
        setSessionCookie(response, auth.token, newExpiresAt, currentCsrfToken);
      }
    }

    return response;
  } catch (error) {
    console.error("[AUTH-ME GET] Error:", error?.message || String(error));
    return applySecurityHeaders(
      NextResponse.json({ user: null, purchases: [], topups: [] }, { status: 200 })
    );
  }
}

export async function HEAD(request) {
  const rateLimitError = enforceRateLimit(request, "HEAD");
  if (rateLimitError) return rateLimitError;

  try {
    const auth = await resolveAuthFromRequest(request);

    if (auth.isSuspended) {
      return applySecurityHeaders(new NextResponse(null, { status: 403 }));
    }

    if (!auth.user) {
      const response = applySecurityHeaders(new NextResponse(null, { status: 401 }));
      if (auth.token) {
        const { clearSessionCookie } = await import("@/lib/auth");
        clearSessionCookie(response);
      }
      return response;
    }

    return applySecurityHeaders(new NextResponse(null, { status: 200 }));
  } catch (error) {
    console.error("[AUTH-ME HEAD] Error:", error?.message || String(error));
    return applySecurityHeaders(new NextResponse(null, { status: 500 }));
  }
}

export async function PATCH(request) {
  const rateLimitError = enforceRateLimit(request, "PATCH");
  if (rateLimitError) return rateLimitError;

  try {
    const csrfValid = await validateCsrf(request);
    if (!csrfValid) {
      return applySecurityHeaders(
        NextResponse.json({ message: "Token keamanan tidak valid. Muat ulang halaman dan coba lagi." }, { status: 403 })
      );
    }

    const auth = await resolveAuthFromRequest(request);

    if (auth.isSuspended) {
      return applySecurityHeaders(
        NextResponse.json({ message: "Akun kamu sedang disuspend admin." }, { status: 403 })
      );
    }

    if (!auth.user) {
      return applySecurityHeaders(
        NextResponse.json({ message: "Belum login." }, { status: 401 })
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return applySecurityHeaders(
        NextResponse.json({ message: "Body permintaan tidak valid (bukan JSON)." }, { status: 400 })
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return applySecurityHeaders(
        NextResponse.json({ message: "Format body harus berupa object JSON." }, { status: 400 })
      );
    }

    const unknownFields = Object.keys(body).filter((k) => !ALLOWED_PATCH_FIELDS.has(k));
    if (unknownFields.length > 0) {
      return applySecurityHeaders(
        NextResponse.json(
          { message: `Field tidak diizinkan: ${unknownFields.join(", ")}. Hanya name, language, avatarUrl yang bisa diubah.` },
          { status: 422 }
        )
      );
    }

    const updates = {};

    if ("name" in body) {
      const name = text(body.name);
      if (!name) {
        return applySecurityHeaders(
          NextResponse.json({ message: "Nama tidak boleh kosong." }, { status: 422 })
        );
      }
      if (name.length > 100) {
        return applySecurityHeaders(
          NextResponse.json({ message: "Nama terlalu panjang (maksimal 100 karakter)." }, { status: 422 })
        );
      }
      updates.name = name;
    }

    if ("language" in body) {
      const lang = text(body.language).toLowerCase().slice(0, 10);
      updates.language = lang;
    }

    if ("avatarUrl" in body) {
      const avatar = text(body.avatarUrl);
      if (avatar && !avatar.startsWith("/uploads/") && !avatar.startsWith("/profile/")) {
        return applySecurityHeaders(
          NextResponse.json(
            { message: "avatarUrl harus berupa path relatif /uploads/… atau kosong." },
            { status: 422 }
          )
        );
      }
      updates.avatarUrl = avatar;
    }

    if (Object.keys(updates).length === 0) {
      return applySecurityHeaders(
        NextResponse.json({ message: "Tidak ada field yang diubah." }, { status: 400 })
      );
    }

    let updatedUser = null;
    await updateDb((db) => {
      if (!Array.isArray(db.users)) return;
      const userRecord = db.users.find((u) => u && u.id === auth.user.id);
      if (!userRecord) return;
      Object.assign(userRecord, updates);
      updatedUser = userRecord;
    });

    if (!updatedUser) {
      return applySecurityHeaders(
        NextResponse.json({ message: "User tidak ditemukan." }, { status: 404 })
      );
    }

    const { sanitizeUser } = await import("@/lib/auth");
    const sanitized = sanitizeUser(updatedUser);

    console.log(`[AUTH-ME PATCH] User ${auth.user.id} updated fields: ${Object.keys(updates).join(", ")}`);

    const response = applySecurityHeaders(
      NextResponse.json({ message: "Profil berhasil diperbarui.", user: sanitized })
    );

    if (auth.token) {
      const { updateSessionExpiration, setSessionCookie } = await import("@/lib/auth");
      const newExpiresAt = await updateSessionExpiration(auth.token);
      if (newExpiresAt) {
        const cookieStore = await cookies();
        const currentCsrfToken = text(cookieStore.get(CSRF_COOKIE_NAME)?.value);
        setSessionCookie(response, auth.token, newExpiresAt, currentCsrfToken);
      }
    }

    return response;
  } catch (error) {
    console.error("[AUTH-ME PATCH] Error:", error?.message || String(error));
    return applySecurityHeaders(
      NextResponse.json({ message: "Terjadi kesalahan server." }, { status: 500 })
    );
  }
}

export async function OPTIONS() {
  const response = new NextResponse(null, { status: 204 });
  applySecurityHeaders(response);
  return response;
}
