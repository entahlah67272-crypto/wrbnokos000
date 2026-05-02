import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

/**
 * GET /api/admin/telegram-accounts/[id]
 * Get specific Telegram account details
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

    // Sanitize sensitive data
    const sanitized = {
      ...account,
      apiHash: account.apiHash ? "***" : undefined,
      sessionString: account.sessionString ? "***" : undefined
    };

    return NextResponse.json(sanitized);
  } catch (error) {
    console.error("[ADMIN-TELEGRAM-GET-ID] Error:", error.message);
    return NextResponse.json(
      { message: "Gagal memuat detail akun." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/telegram-accounts/[id]
 * Update Telegram account details (price, status, password check, etc)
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

  const updates = {};
  
  if (payload?.price !== undefined) {
    updates.price = Math.max(0, Math.floor(Number(payload.price) || 0));
  }

  if (payload?.status !== undefined) {
    const validStatuses = ["pending", "active", "inactive"];
    if (validStatuses.includes(String(payload.status).toLowerCase())) {
      updates.status = String(payload.status).toLowerCase();
    }
  }

  if (payload?.hasPassword !== undefined) {
    updates.hasPassword = payload.hasPassword === true;
  }

  if (payload?.label !== undefined) {
    updates.label = String(payload.label || "").trim();
  }

  if (payload?.country !== undefined) {
    updates.country = String(payload.country || "").trim();
  }

  if (payload?.sessionString !== undefined && currentUser.role === "admin") {
    // Only admin can update session string
    updates.sessionString = String(payload.sessionString || "").trim() || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ message: "Tidak ada perubahan yang dikirim." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    if (!Array.isArray(db.telegramAccounts)) {
      db.telegramAccounts = [];
    }

    const account = db.telegramAccounts.find(acc => acc.id === accountId);
    if (!account) {
      return { error: "Akun Telegram tidak ditemukan.", status: 404 };
    }

    Object.assign(account, updates);
    account.updatedAt = new Date().toISOString();

    console.log(`[ADMIN-TELEGRAM] Account updated: ${account.phoneNumber}`);

    return { account };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  // Sanitize response
  const sanitized = {
    ...result.account,
    apiHash: result.account.apiHash ? "***" : undefined,
    sessionString: result.account.sessionString ? "***" : undefined
  };

  return NextResponse.json(sanitized);
}

/**
 * DELETE /api/admin/telegram-accounts/[id]
 * Delete a Telegram account
 */
export async function DELETE(request, { params: paramsPromise }) {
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

  const result = await updateDb((db) => {
    if (!Array.isArray(db.telegramAccounts)) {
      return { error: "Akun Telegram tidak ditemukan.", status: 404 };
    }

    const index = db.telegramAccounts.findIndex(acc => acc.id === accountId);
    if (index === -1) {
      return { error: "Akun Telegram tidak ditemukan.", status: 404 };
    }

    const removed = db.telegramAccounts.splice(index, 1)[0];
    console.log(`[ADMIN-TELEGRAM] Account deleted: ${removed.phoneNumber}`);

    return { success: true };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json({ message: "Akun Telegram berhasil dihapus." });
}
