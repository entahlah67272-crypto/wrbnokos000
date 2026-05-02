import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { readDb, updateDb, normalizePromoCode } from "@/lib/db";
import { generateId } from "@/lib/security";

export async function GET() {
  const auth = await getAuthContext();
  if (auth.userRecord?.role !== "admin") {
    return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  }

  const db = await readDb();
  const promosWithStats = db.promoCodes.map((p) => {
    const usageCount = db.promoUsage.filter((u) => u.promoId === p.id).length;
    return { ...p, usageCount };
  });

  return NextResponse.json({ promos: promosWithStats });
}

export async function POST(request) {
  const auth = await getAuthContext();
  if (auth.userRecord?.role !== "admin") {
    return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const { discountPercent, maxClaims, oncePerUser, isActive } = payload;
  let code = String(payload.code || "").trim().toUpperCase();

  if (!code && payload.generateRandom) {
    code = Math.random().toString(36).substring(2, 10).toUpperCase();
  }

  if (!code) {
    return NextResponse.json({ message: "Kode promo atau generate random harus diisi." }, { status: 400 });
  }

  const discount = Number(discountPercent);
  if (isNaN(discount) || discount < 0 || discount > 100) {
    return NextResponse.json({ message: "Persentase diskon harus antara 0-100." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    if (db.promoCodes.some((p) => p.code === code)) {
      return { error: "Kode promo sudah ada.", status: 409 };
    }

    const newPromo = normalizePromoCode({
      id: generateId("prm"),
      code,
      discountPercent: discount,
      maxClaims: Number(maxClaims) || 0,
      oncePerUser: Boolean(oncePerUser),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      createdAt: new Date().toISOString()
    });

    db.promoCodes.push(newPromo);
    return { promo: newPromo };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json({ message: "Kode promo berhasil dibuat.", promo: result.promo });
}

export async function PATCH(request) {
  const auth = await getAuthContext();
  if (auth.userRecord?.role !== "admin") {
    return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const { id, isActive } = payload;
  if (!id) {
    return NextResponse.json({ message: "ID promo wajib diisi." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const promo = db.promoCodes.find((p) => p.id === id);
    if (!promo) {
      return { error: "Kode promo tidak ditemukan.", status: 404 };
    }

    if (isActive !== undefined) promo.isActive = Boolean(isActive);
    if (payload.maxClaims !== undefined) promo.maxClaims = Number(payload.maxClaims) || 0;
    if (payload.oncePerUser !== undefined) promo.oncePerUser = Boolean(payload.oncePerUser);
    
    promo.updatedAt = new Date().toISOString();
    return { promo };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json({ message: "Kode promo berhasil diperbarui.", promo: result.promo });
}

export async function DELETE(request) {
  const auth = await getAuthContext();
  if (auth.userRecord?.role !== "admin") {
    return NextResponse.json({ message: "Akses ditolak." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ message: "ID promo wajib diisi." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const index = db.promoCodes.findIndex((p) => p.id === id);
    if (index === -1) {
      return { error: "Kode promo tidak ditemukan.", status: 404 };
    }

    db.promoCodes.splice(index, 1);
    // Optionally delete usage history? Usually better to keep it but for clean db we could. 
    // For now we just remove the promo code.
    return { success: true };
  });

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  return NextResponse.json({ message: "Kode promo berhasil dihapus." });
}
