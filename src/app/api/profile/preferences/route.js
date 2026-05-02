import { NextResponse } from "next/server";
import { getAuthContext, sanitizeUser } from "@/lib/auth";
import { updateDb } from "@/lib/db";
import { normalizeLanguage } from "@/lib/site-settings";

export async function PATCH(request) {
  const auth = await getAuthContext();
  if (auth.isSuspended) {
    return NextResponse.json({ message: "Akun kamu sedang disuspend admin." }, { status: 403 });
  }

  if (!auth.user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload preferensi tidak valid." }, { status: 400 });
  }

  const nextLanguage = normalizeLanguage(payload?.language);
  const result = await updateDb((db) => {
    const user = db.users.find((item) => item.id === auth.user.id);
    if (!user) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    user.language = nextLanguage;
    user.updatedAt = new Date().toISOString();

    return {
      user: sanitizeUser(user)
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json({
    message: "Preferensi bahasa berhasil diperbarui.",
    user: result.user
  });
}

function shouldShowErrorPage(request) {
  const accept = String(request.headers.get("accept") || "").toLowerCase();
  return accept.includes("text/html");
}

export async function GET(request) {
  if (shouldShowErrorPage(request)) {
    return NextResponse.rewrite(new URL("/405", request.url), { status: 405 });
  }
  return NextResponse.json({ message: "Metode GET tidak diijinkan." }, { status: 405 });
}

export async function POST(request) {
  if (shouldShowErrorPage(request)) {
    return NextResponse.rewrite(new URL("/405", request.url), { status: 405 });
  }
  return NextResponse.json({ message: "Metode POST tidak diijinkan." }, { status: 405 });
}
