import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

/**
 * GET /api/admin/telegram-pricing
 * Get all Telegram account pricing information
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
    const accounts = (db.telegramAccounts || []).map(acc => ({
      id: acc.id,
      phoneNumber: acc.phoneNumber,
      country: acc.country,
      label: acc.label,
      price: acc.price,
      hasPassword: acc.hasPassword,
      status: acc.status,
      createdAt: acc.createdAt,
      updatedAt: acc.updatedAt
    }));

    // Calculate summary
    const summary = {
      totalAccounts: accounts.length,
      activeAccounts: accounts.filter(a => a.status === "active").length,
      inactiveAccounts: accounts.filter(a => a.status === "inactive").length,
      pendingAccounts: accounts.filter(a => a.status === "pending").length,
      passwordProtectedAccounts: accounts.filter(a => a.hasPassword).length
    };

    return NextResponse.json({
      accounts,
      summary
    });
  } catch (error) {
    console.error("[ADMIN-TELEGRAM-PRICING] Error:", error.message);
    return NextResponse.json(
      { message: "Gagal memuat data harga Telegram." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/telegram-pricing/set-bulk
 * Set prices for multiple Telegram accounts at once
 * 
 * Payload:
 * - prices: Array of { accountId, price }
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

  const prices = Array.isArray(payload?.prices) ? payload.prices : [];

  if (prices.length === 0) {
    return NextResponse.json({ message: "Data harga wajib diisi." }, { status: 400 });
  }

  // Validate prices
  for (const item of prices) {
    if (!item.accountId) {
      return NextResponse.json({ message: "Account ID wajib diisi untuk setiap harga." }, { status: 400 });
    }
    if (item.price === undefined || typeof item.price !== "number") {
      return NextResponse.json({ message: "Price wajib berupa angka untuk setiap akun." }, { status: 400 });
    }
    if (item.price < 0) {
      return NextResponse.json({ message: "Harga tidak boleh negatif." }, { status: 400 });
    }
  }

  const result = await updateDb((db) => {
    if (!Array.isArray(db.telegramAccounts)) {
      return { error: "Tidak ada akun Telegram yang ditemukan.", status: 404 };
    }

    let updatedCount = 0;
    const updates = [];

    for (const item of prices) {
      const account = db.telegramAccounts.find(acc => acc.id === item.accountId);
      if (account) {
        const oldPrice = account.price;
        account.price = Math.max(0, Math.floor(item.price));
        account.updatedAt = new Date().toISOString();
        updatedCount++;

        updates.push({
          accountId: account.id,
          phoneNumber: account.phoneNumber,
          oldPrice,
          newPrice: account.price
        });

        console.log(
          `[ADMIN-TELEGRAM-PRICING] Price updated for ${account.phoneNumber}: ${oldPrice} -> ${account.price}`
        );
      }
    }

    if (updatedCount === 0) {
      return { error: "Tidak ada akun yang ditemukan untuk diupdate.", status: 404 };
    }

    return { updatedCount, updates };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json({
    message: `${result.updatedCount} akun berhasil diupdate harganya.`,
    updates: result.updates
  });
}
