import { NextResponse } from "next/server";
import {
  canDisconnectProvider,
  getAuthContext,
  getEnabledAuthProviders,
  normalizeAuthProvider,
  sanitizeUser
} from "@/lib/auth";
import { updateDb } from "@/lib/db";

function clearProviderFields(user, provider) {
  if (provider === "google") {
    user.googleId = "";
    user.googleEmail = "";
    return;
  }

  if (provider === "telegram") {
    user.telegramId = "";
    user.telegramUsername = "";
    return;
  }

  if (provider === "github") {
    user.githubId = "";
    user.githubUsername = "";
    user.githubEmail = "";
    return;
  }

  if (provider === "fingerprint") {
    user.webauthnCredentials = [];
    return;
  }
}

export async function DELETE(request) {
  const auth = await getAuthContext();
  if (auth.isSuspended) {
    return NextResponse.json({ message: "Akun kamu sedang disuspend admin." }, { status: 403 });
  }

  if (!auth.userRecord) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const provider = normalizeAuthProvider(payload?.provider);
  if (!provider || provider === "credentials") {
    return NextResponse.json({ message: "Provider tidak didukung untuk dilepas." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const user = db.users.find((item) => item.id === auth.userRecord.id);
    if (!user) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    if (String(user.status || "").toLowerCase() === "suspended") {
      return { error: "Akun kamu sedang disuspend admin.", status: 403 };
    }

    const isConnected =
      (provider === "google" && String(user.googleId || "").trim()) ||
      (provider === "telegram" && String(user.telegramId || "").trim()) ||
      (provider === "github" && String(user.githubId || "").trim()) ||
      (provider === "fingerprint" && Array.isArray(user.webauthnCredentials) && user.webauthnCredentials.length > 0);

    if (!isConnected) {
      return { error: "Akun ini belum terhubung.", status: 400 };
    }

    if (!canDisconnectProvider(user, provider)) {
      return {
        error: "Tautan ini belum bisa dilepas karena akunmu harus tetap punya minimal satu metode login aktif.",
        status: 400
      };
    }

    clearProviderFields(user, provider);
    const remainingProviders = getEnabledAuthProviders(user);
    user.authProvider =
      remainingProviders.find((item) => item !== "credentials") ||
      (remainingProviders.includes("credentials") ? "local" : "");
    user.updatedAt = new Date().toISOString();

    return { user: sanitizeUser(user) };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json({
    message: `Akun ${provider} berhasil diputuskan.`,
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
