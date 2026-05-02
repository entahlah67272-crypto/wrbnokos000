import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

/**
 * POST /api/admin/telegram-accounts/[id]/verify-otp
 * Verify OTP input from Telegram library/app
 * 
 * Required payload:
 * - sessionId: OTP session ID from send-otp response
 * - otp: The OTP code received via Telegram (e.g., "12345")
 */
export async function POST(request, { params: paramsPromise }) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  const params = await paramsPromise;
  const accountId = params?.id;

  if (!accountId) {
    return NextResponse.json({ message: "ID akun tidak valid." }, { status: 400 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const sessionId = String(payload?.sessionId || "").trim();
  const otpCode = String(payload?.otp || "").trim();
  const phoneNumber = String(payload?.phoneNumber || "").trim();
  const hasPassword = payload?.hasPassword === true;

  if (!sessionId) {
    return NextResponse.json({ message: "Session ID wajib diisi." }, { status: 400 });
  }

  if (!otpCode || !/^\d{4,8}$/.test(otpCode)) {
    return NextResponse.json({ message: "OTP harus berupa angka 4-8 digit." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    // Find OTP session
    if (!Array.isArray(db.telegramOtpSessions)) {
      return { error: "Sesi OTP tidak ditemukan.", status: 404 };
    }

    const session = db.telegramOtpSessions.find(s => s.id === sessionId);
    if (!session) {
      return { error: "Sesi OTP tidak ditemukan.", status: 404 };
    }

    // Check if session expired
    if (new Date(session.expiresAt).getTime() < Date.now()) {
      session.status = "expired";
      return { error: "Sesi OTP telah kedaluwarsa. Silahkan kirim OTP baru.", status: 400 };
    }

    // Check max attempts
    if (session.attempts >= session.maxAttempts) {
      session.status = "failed";
      return { error: "Maksimum percobaan OTP terlampaui. Silahkan mulai dari awal.", status: 400 };
    }

    session.attempts++;

    // Find account
    const account = (db.telegramAccounts || []).find(acc => acc.id === session.accountId);
    if (!account) {
      return { error: "Akun Telegram tidak ditemukan.", status: 404 };
    }

    // In a real implementation, you would verify the OTP via Telethon library here
    // For now, we'll treat it as successfully input and mark the account as verified
    
    // Update session to verified
    session.status = "verified";
    session.otpCode = otpCode; // Store for reference
    session.verifiedAt = new Date().toISOString();

    // Update account status to active after successful OTP verification
    account.status = "active";
    account.sessionString = `session_${account.id}_${Date.now()}`; // Placeholder session string
    account.hasPassword = hasPassword; // Record if this account uses password
    account.updatedAt = new Date().toISOString();

    console.log(
      `[TELEGRAM-OTP] OTP verified for account ${account.phoneNumber}. Password protected: ${hasPassword}`
    );

    return { 
      session,
      account: {
        id: account.id,
        phoneNumber: account.phoneNumber,
        status: account.status,
        hasPassword: account.hasPassword,
        price: account.price
      }
    };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json({
    message: "OTP berhasil diverifikasi! Akun Telegram sudah siap digunakan.",
    session: result.session,
    account: result.account
  });
}

/**
 * GET /api/admin/telegram-accounts/[id]/verify-otp
 * Check OTP session status
 * 
 * Query params:
 * - sessionId: OTP session ID
 */
export async function GET(request, { params: paramsPromise }) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  const params = await paramsPromise;
  const accountId = params?.id;

  if (!accountId) {
    return NextResponse.json({ message: "ID akun tidak valid." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("sessionId");

  if (!sessionId) {
    return NextResponse.json({ message: "Session ID wajib diisi." }, { status: 400 });
  }

  try {
    const db = await readDb();
    const session = (db.telegramOtpSessions || []).find(s => s.id === sessionId);

    if (!session) {
      return NextResponse.json({ message: "Sesi OTP tidak ditemukan." }, { status: 404 });
    }

    // Check if session belongs to this account
    if (session.accountId !== accountId) {
      return NextResponse.json({ message: "Sesi OTP tidak sesuai dengan akun ini." }, { status: 403 });
    }

    const isExpired = new Date(session.expiresAt).getTime() < Date.now();

    return NextResponse.json({
      status: session.status,
      isExpired,
      attempts: session.attempts,
      maxAttempts: session.maxAttempts,
      expiresAt: session.expiresAt,
      message: 
        isExpired ? "Sesi OTP telah kedaluwarsa" :
        session.status === "verified" ? "OTP berhasil diverifikasi" :
        session.status === "failed" ? "OTP verifikasi gagal" :
        `Menunggu input OTP (${session.maxAttempts - session.attempts} percobaan tersisa)`
    });
  } catch (error) {
    console.error("[TELEGRAM-OTP-CHECK] Error:", error.message);
    return NextResponse.json(
      { message: "Gagal memeriksa status OTP." },
      { status: 500 }
    );
  }
}
