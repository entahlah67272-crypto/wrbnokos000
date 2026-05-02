import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { generateId } from "@/lib/security";
import { normalizeTelegramPhoneForStorage } from "@/lib/telegram-session";
import { normalizeTelegramId } from "@/lib/telegram-identity";

export async function GET(request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const db = await readDb();
  return NextResponse.json({ accounts: db.telegramAccounts || [] });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const payload = await request.json();
    const { 
      sessionString, 
      country, 
      countryId, 
      prefix, 
      isoCode, 
      price,
      twoFactorPassword
    } = payload;
    const phoneNumber = normalizeTelegramPhoneForStorage(payload?.phoneNumber);
    const telegramId = normalizeTelegramId(payload?.telegramId);
    const normalizedSessionString = String(sessionString || "").trim();

    if (!phoneNumber) {
      return NextResponse.json({ message: "Nomor telepon wajib diisi." }, { status: 400 });
    }

    if (!normalizedSessionString) {
      return NextResponse.json(
        { message: "Session string belum dibuat. Kirim dan verifikasi OTP Telegram dulu." },
        { status: 400 }
      );
    }

    const result = await updateDb((db) => {
      if (!db.telegramAccounts) db.telegramAccounts = [];

      const exists = db.telegramAccounts.some(
        (account) => normalizeTelegramPhoneForStorage(account.phoneNumber) === phoneNumber
      );

      if (exists) {
        return { success: false, message: "Nomor Telegram ini sudah ada di Server 7." };
      }
      
      const newAccount = {
        id: generateId("tacc"),
        phoneNumber,
        telegramId,
        sessionString: normalizedSessionString,
        country,
        countryId,
        prefix,
        isoCode,
        price,
        twoFactorPassword,
        isActive: true,
        createdAt: new Date().toISOString()
      };

      db.telegramAccounts.unshift(newAccount);
      return { success: true, account: newAccount };
    });

    if (!result.success) {
      return NextResponse.json({ message: result.message || "Gagal menambahkan akun Telegram." }, { status: 400 });
    }

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ message: "ID is required" }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const initialCount = db.telegramAccounts?.length || 0;
    db.telegramAccounts = (db.telegramAccounts || []).filter(acc => acc.id !== id);
    
    if ((db.telegramAccounts?.length || 0) === initialCount) {
      return { success: false, message: "Account not found" };
    }
    
    return { success: true, message: "Account deleted" };
  });

  return NextResponse.json(result);
}

export async function PATCH(request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ message: "ID is required" }, { status: 400 });
    }

    const result = await updateDb((db) => {
      const account = (db.telegramAccounts || []).find(acc => acc.id === id);
      if (!account) return { success: false, message: "Account not found" };

      if (body.isActive !== undefined) account.isActive = Boolean(body.isActive);
      if (body.price !== undefined) account.price = Number(body.price);
      if (body.twoFactorPassword !== undefined) account.twoFactorPassword = String(body.twoFactorPassword || "").trim();
      if (body.telegramId !== undefined) account.telegramId = normalizeTelegramId(body.telegramId);
      
      return { success: true, account };
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
