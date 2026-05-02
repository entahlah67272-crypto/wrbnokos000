import { NextResponse } from "next/server";
import { getCurrentUser, sanitizeUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

function normalizeAmount(value) {
  if (value === undefined || value === null || value === "") return 0;
  
  // Handle Indonesian thousand separator (dot) if it looks like one
  // e.g. "10.000" -> "10000"
  // But be careful not to break actual decimals if they use dots (though rare in IDR)
  let strValue = String(value).trim();
  if (strValue.includes(".") && !strValue.includes(",")) {
    // If there's a dot but no comma, and the dot is followed by 3 digits, it's likely a thousand separator
    if (/\.\d{3}($|\.)/.test(strValue)) {
       strValue = strValue.replace(/\./g, "");
    }
  } else if (strValue.includes(",")) {
    // If there's a comma, it's likely a decimal separator (Indonesian style)
    strValue = strValue.replace(/\./g, "").replace(",", ".");
  }

  const amount = Math.floor(Number(strValue));
  return Number.isFinite(amount) ? amount : 0;
}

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
    const users = Array.isArray(db.users)
      ? db.users
          .map((user) => sanitizeUser(user))
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      : [];

    console.log(`[ADMIN-GET] Loaded ${users.length} users from database`);
    
    return NextResponse.json({ users });
  } catch (error) {
    console.error(`[ADMIN-GET] Error loading users:`, error.message);
    return NextResponse.json(
      { message: "Gagal memuat data user." },
      { status: 500 }
    );
  }
}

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

  const userId = String(payload?.userId || "").trim();
  const amount = normalizeAmount(payload?.amount);

  if (!userId) {
    return NextResponse.json({ message: "User id wajib diisi." }, { status: 400 });
  }

  if (amount === 0) {
    return NextResponse.json({ message: "Nominal tidak boleh kosong." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const target = db.users.find((item) => item.id === userId);
    if (!target) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    const oldBalance = Number(target.balance) || 0;
    target.balance = Math.max(0, Math.floor(oldBalance + amount));
    target.updatedAt = new Date().toISOString();

    console.log(`[ADMIN] Added balance for user ${userId}: ${oldBalance} + ${amount} = ${target.balance}`);

    return {
      user: sanitizeUser(target),
      amount,
      balance: target.balance,
      oldBalance
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  console.log(`[ADMIN] Balance update response:`, {
    userId,
    oldBalance: result.oldBalance,
    amount: result.amount,
    newBalance: result.balance
  });

  return NextResponse.json({
    message: "Saldo user berhasil ditambah.",
    user: result.user,
    amount: result.amount,
    balance: result.balance
  });
}
