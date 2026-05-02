import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { readDb } from "@/lib/db";

export async function POST(request) {
  const auth = await getAuthContext();
  if (!auth.userRecord) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const code = String(payload?.code || "").trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ message: "Kode promo wajib diisi." }, { status: 400 });
  }

  const db = await readDb();
  const promo = db.promoCodes.find((p) => p.code === code);

  if (!promo) {
    return NextResponse.json({ message: "Kode promo tidak ditemukan." }, { status: 404 });
  }

  if (!promo.isActive) {
    return NextResponse.json({ message: "Kode promo ini sudah tidak aktif." }, { status: 400 });
  }

  // Check global limit
  const globalClaims = db.promoUsage.filter((u) => u.promoId === promo.id).length;
  if (promo.maxClaims > 0 && globalClaims >= promo.maxClaims) {
    return NextResponse.json({ message: "Kode promo ini sudah mencapai batas penggunaan." }, { status: 400 });
  }

  // Check once per user
  if (promo.oncePerUser) {
    const userClaimed = db.promoUsage.some((u) => u.promoId === promo.id && u.userId === auth.userRecord.id);
    if (userClaimed) {
      return NextResponse.json({ message: "Kamu sudah pernah menggunakan kode promo ini." }, { status: 400 });
    }
  }

  return NextResponse.json({
    message: "Kode promo berhasil terdeteksi.",
    promo: {
      id: promo.id,
      code: promo.code,
      discountPercent: promo.discountPercent
    }
  });
}
