import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { generateId } from "@/lib/security";
import {
  mapTelegramLoginError,
  maskTelegramPhone,
  normalizeTelegramPhoneForStorage,
  sendTelegramLoginCode
} from "@/lib/telegram-session";

export const runtime = "nodejs";

function unauthorizedResponse() {
  return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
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

  const phoneNumber = normalizeTelegramPhoneForStorage(payload?.phoneNumber);
  if (!phoneNumber) {
    return NextResponse.json({ message: "Nomor telepon wajib diisi." }, { status: 400 });
  }

  const db = await readDb();
  const alreadyExists = (db.telegramAccounts || []).some(
    (account) => normalizeTelegramPhoneForStorage(account.phoneNumber) === phoneNumber
  );

  if (alreadyExists) {
    return NextResponse.json({ message: "Nomor Telegram ini sudah ada di Server 7." }, { status: 409 });
  }

  try {
    const login = await sendTelegramLoginCode(phoneNumber);
    const loginSessionId = generateId("tglogin");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await updateDb((nextDb) => {
      const now = Date.now();
      nextDb.telegramLoginSessions = (nextDb.telegramLoginSessions || []).filter((session) => {
        const expiry = new Date(session.expiresAt).getTime();
        return Number.isFinite(expiry) && expiry > now && session.status !== "verified";
      });

      nextDb.telegramLoginSessions.push({
        id: loginSessionId,
        phoneNumber: login.phoneNumber,
        telegramPhoneNumber: login.telegramPhoneNumber,
        phoneCodeHash: login.phoneCodeHash,
        pendingSessionString: login.pendingSessionString,
        isCodeViaApp: login.isCodeViaApp,
        status: "waiting_otp",
        attempts: 0,
        maxAttempts: 5,
        createdAt: new Date().toISOString(),
        expiresAt
      });

      return { success: true };
    });

    return NextResponse.json({
      loginSessionId,
      phoneNumber: login.phoneNumber,
      maskedPhoneNumber: maskTelegramPhone(login.phoneNumber),
      isCodeViaApp: login.isCodeViaApp,
      expiresAt,
      message: login.isCodeViaApp
        ? "OTP real sudah dikirim ke aplikasi Telegram akun itu."
        : "OTP real sudah dikirim oleh Telegram. Cek aplikasi Telegram atau SMS."
    });
  } catch (error) {
    console.error("[NOKTEL-LOGIN-SEND-CODE] Error:", error);
    return NextResponse.json({ message: mapTelegramLoginError(error) }, { status: 500 });
  }
}
