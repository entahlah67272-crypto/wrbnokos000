import { NextResponse } from "next/server";
import { getAuthContext, getConnectedAccounts } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { sanitizePurchaseForUser } from "@/lib/purchase-status";
import { cookies } from "next/headers";
import { CSRF_COOKIE_NAME } from "@/lib/csrf-config";

export async function GET(request) {
  try {
    const auth = await getAuthContext();
    if (auth.isSuspended) {
      return NextResponse.json({ message: "Akun kamu sedang disuspend admin." }, { status: 403 });
    }

    if (!auth.user) {
      const allowGuestSnapshot = String(request.headers.get("x-auth-guest-ok") || "").trim() === "1";
      const response = allowGuestSnapshot
        ? NextResponse.json({ user: null, purchases: [], topups: [] })
        : NextResponse.json({ message: "Belum login." }, { status: 401 });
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

    const responseData = {
      user: auth.user,
      purchases,
      topups
    };

    const response = NextResponse.json(responseData);

    if (auth.token) {
      const { updateSessionExpiration, setSessionCookie } = await import("@/lib/auth");
      const newExpiresAt = await updateSessionExpiration(auth.token);
      if (newExpiresAt) {
        const cookieStore = await cookies();
        const currentCsrfToken = String(cookieStore.get(CSRF_COOKIE_NAME)?.value || "").trim();
        setSessionCookie(response, auth.token, newExpiresAt, currentCsrfToken);
      }
    }

    return response;
  } catch (error) {
    console.error("[AUTH-ME] Error loading user data:", error?.message || String(error));
    // Return null user instead of error to prevent breaking the page
    return NextResponse.json({ user: null, purchases: [], topups: [] }, { status: 200 });
  }
}
