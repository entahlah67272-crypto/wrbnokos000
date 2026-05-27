import { NextResponse } from "next/server";
import { getAuthContext, sanitizeUser } from "@/lib/auth";
import { methodNotAllowedResponse } from "@/lib/api-error-response";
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

  const result = await updateDb((db) => {
    const user = db.users.find((item) => item.id === auth.user.id);
    if (!user) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    if (payload?.language !== undefined) {
      user.language = normalizeLanguage(payload.language);
    }

    if (payload?.whatsapp !== undefined) {
      const cleanWa = String(payload.whatsapp).replace(/\D/g, "");
      if (cleanWa) {
        let normalizedWa = cleanWa;
        if (normalizedWa.startsWith("08")) {
          normalizedWa = `628${normalizedWa.slice(2)}`;
        } else if (normalizedWa.startsWith("8")) {
          normalizedWa = `628${normalizedWa.slice(1)}`;
        }
        user.whatsapp = normalizedWa;
      } else {
        user.whatsapp = "";
      }
    }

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

export async function GET(request) {
  return methodNotAllowedResponse(request, "GET");
}

export async function POST(request) {
  return methodNotAllowedResponse(request, "POST");
}
