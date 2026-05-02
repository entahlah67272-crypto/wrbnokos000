import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

/**
 * GET /api/admin/telegram-accounts/[id]/password-check
 * Check if Telegram account uses password protection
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

  try {
    const db = await readDb();
    const account = (db.telegramAccounts || []).find(acc => acc.id === accountId);

    if (!account) {
      return NextResponse.json({ message: "Akun Telegram tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({
      accountId: account.id,
      phoneNumber: account.phoneNumber,
      hasPassword: account.hasPassword,
      status: account.status,
      createdAt: account.createdAt,
      lastChecked: account.lastPasswordCheck || null,
      message: account.hasPassword 
        ? "Akun ini dilindungi dengan password" 
        : "Akun ini tidak dilindungi dengan password"
    });
  } catch (error) {
    console.error("[TELEGRAM-PASSWORD-CHECK] Error:", error.message);
    return NextResponse.json(
      { message: "Gagal memeriksa password protection." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/telegram-accounts/[id]/password-check
 * Update password protection status for an account
 */
export async function PATCH(request, { params: paramsPromise }) {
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

  if (payload?.hasPassword === undefined) {
    return NextResponse.json({ message: "Field hasPassword wajib diisi." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    if (!Array.isArray(db.telegramAccounts)) {
      return { error: "Akun Telegram tidak ditemukan.", status: 404 };
    }

    const account = db.telegramAccounts.find(acc => acc.id === accountId);
    if (!account) {
      return { error: "Akun Telegram tidak ditemukan.", status: 404 };
    }

    const previousHasPassword = account.hasPassword;
    account.hasPassword = payload.hasPassword === true;
    account.lastPasswordCheck = new Date().toISOString();
    account.updatedAt = new Date().toISOString();

    console.log(
      `[ADMIN-TELEGRAM] Password protection updated for ${account.phoneNumber}: ${previousHasPassword} -> ${account.hasPassword}`
    );

    return { account };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json({
    message: `Status password protection berhasil diubah menjadi: ${result.account.hasPassword ? "Terlindungi" : "Tidak Terlindungi"}`,
    account: {
      id: result.account.id,
      phoneNumber: result.account.phoneNumber,
      hasPassword: result.account.hasPassword,
      status: result.account.status
    }
  });
}
