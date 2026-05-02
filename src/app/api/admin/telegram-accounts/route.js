import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { generateId } from "@/lib/security";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

/**
 * GET /api/admin/telegram-accounts
 * Retrieve all Telegram accounts (admin only)
 */
export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  try {
    const db = await readDb();
    const telegramAccounts = Array.isArray(db.telegramAccounts) 
      ? db.telegramAccounts.map(account => ({
          ...account,
          // Don't expose sensitive data to client
          apiHash: account.apiHash ? "***" : undefined,
          sessionString: account.sessionString ? "***" : undefined
        }))
      : [];

    return NextResponse.json({ telegramAccounts });
  } catch (error) {
    console.error("[ADMIN-TELEGRAM-GET] Error:", error.message);
    return NextResponse.json(
      { message: "Gagal memuat akun Telegram." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/telegram-accounts
 * Add a new Telegram account with phone number, API ID, and API Hash
 */
export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const phoneNumber = String(payload?.phoneNumber || "").trim();
  const apiId = String(payload?.apiId || "").trim();
  const apiHash = String(payload?.apiHash || "").trim();
  const price = Math.max(0, Math.floor(Number(payload?.price) || 0));
  const hasPassword = payload?.hasPassword === true;
  const country = String(payload?.country || "").trim();
  const label = String(payload?.label || "").trim();

  if (!phoneNumber) {
    return NextResponse.json({ message: "Nomor telepon wajib diisi." }, { status: 400 });
  }

  if (!apiId) {
    return NextResponse.json({ message: "API ID wajib diisi." }, { status: 400 });
  }

  if (!apiHash) {
    return NextResponse.json({ message: "API Hash wajib diisi." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    // Initialize array if doesn't exist
    if (!Array.isArray(db.telegramAccounts)) {
      db.telegramAccounts = [];
    }

    // Check if account already exists
    const existing = db.telegramAccounts.find(acc => acc.phoneNumber === phoneNumber);
    if (existing) {
      return { error: "Nomor telepon sudah terdaftar.", status: 400 };
    }

    const newAccount = {
      id: generateId(),
      phoneNumber,
      apiId,
      apiHash,
      price,
      hasPassword,
      country,
      label,
      status: "pending", // pending, active, inactive
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sessionString: null, // Will be set after successful OTP verification
      sessionFile: null
    };

    db.telegramAccounts.push(newAccount);

    console.log(`[ADMIN-TELEGRAM] New account added: ${phoneNumber}`);

    return { account: newAccount };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json(result.account, { status: 201 });
}
