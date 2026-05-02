import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { completeTelegramLogin, mapTelegramLoginError } from "@/lib/telegram-session";

export const runtime = "nodejs";

function unauthorizedResponse() {
  return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
}

async function markLoginAttempt(loginSessionId, updater) {
  await updateDb((db) => {
    const session = (db.telegramLoginSessions || []).find((item) => item.id === loginSessionId);
    if (!session) {
      return { success: false };
    }

    updater(session);
    session.updatedAt = new Date().toISOString();
    return { success: true };
  });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return unauthorizedResponse();
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const loginSessionId = String(payload?.loginSessionId || "").trim();
  const otpCode = String(payload?.otpCode || payload?.otp || "").trim();
  const twoFactorPassword = String(payload?.twoFactorPassword || "").trim();

  if (!loginSessionId) {
    return NextResponse.json({ message: "Sesi login Telegram tidak ditemukan." }, { status: 400 });
  }

  const db = await readDb();
  const session = (db.telegramLoginSessions || []).find((item) => item.id === loginSessionId);

  if (!session) {
    return NextResponse.json({ message: "Sesi login Telegram tidak ditemukan." }, { status: 404 });
  }

  if (new Date(session.expiresAt).getTime() < Date.now()) {
    await markLoginAttempt(loginSessionId, (nextSession) => {
      nextSession.status = "expired";
    });

    return NextResponse.json(
      { message: "Sesi OTP sudah kedaluwarsa. Kirim OTP baru dari panel admin." },
      { status: 400 }
    );
  }

  if ((Number(session.attempts) || 0) >= (Number(session.maxAttempts) || 5)) {
    await markLoginAttempt(loginSessionId, (nextSession) => {
      nextSession.status = "failed";
    });

    return NextResponse.json(
      { message: "Percobaan OTP terlalu banyak. Kirim OTP baru dari panel admin." },
      { status: 400 }
    );
  }

  const passwordOnly = session.status === "password_required";
  if (!passwordOnly && !/^\d{4,8}$/.test(otpCode)) {
    return NextResponse.json({ message: "OTP harus berupa angka 4-8 digit." }, { status: 400 });
  }

  try {
    const result = await completeTelegramLogin({
      telegramPhoneNumber: session.telegramPhoneNumber,
      phoneCodeHash: session.phoneCodeHash,
      pendingSessionString: session.pendingSessionString,
      otpCode,
      twoFactorPassword,
      passwordOnly
    });

    if (result.requiresPassword) {
      await markLoginAttempt(loginSessionId, (nextSession) => {
        nextSession.status = "password_required";
        nextSession.pendingSessionString = result.pendingSessionString || nextSession.pendingSessionString;
        nextSession.passwordHint = result.passwordHint || "";
      });

      return NextResponse.json(
        {
          requiresPassword: true,
          passwordHint: result.passwordHint || "",
          message: result.passwordHint
            ? `Akun memakai password 2FA. Hint: ${result.passwordHint}`
            : "Akun memakai password 2FA. Masukkan password Telegram akun ini."
        },
        { status: 409 }
      );
    }

    if (!result.sessionString) {
      throw new Error("Session string tidak berhasil dibuat.");
    }

    await markLoginAttempt(loginSessionId, (nextSession) => {
      nextSession.status = "verified";
      nextSession.pendingSessionString = null;
      nextSession.phoneCodeHash = null;
      nextSession.verifiedAt = new Date().toISOString();
      nextSession.hasPassword = Boolean(result.hasPassword);
      nextSession.telegramId = result.telegramId || "";
      nextSession.telegramUsername = result.telegramUsername || "";
    });

    return NextResponse.json({
      message: "OTP berhasil diverifikasi. Session string sudah dibuat otomatis.",
      phoneNumber: session.phoneNumber,
      sessionString: result.sessionString,
      hasPassword: Boolean(result.hasPassword),
      telegramId: result.telegramId || "",
      telegramUsername: result.telegramUsername || ""
    });
  } catch (error) {
    console.error("[NOKTEL-LOGIN-VERIFY] Error:", error);
    const message = mapTelegramLoginError(error);

    await markLoginAttempt(loginSessionId, (nextSession) => {
      nextSession.attempts = (Number(nextSession.attempts) || 0) + 1;
      if (nextSession.attempts >= (Number(nextSession.maxAttempts) || 5)) {
        nextSession.status = "failed";
      }
      nextSession.lastError = message;
    });

    return NextResponse.json({ message }, { status: 400 });
  }
}
