import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { cancelPakasirTransaction } from "@/lib/pakasir";
import { readDb, updateDb } from "@/lib/db";

function normalizeCancelStatus(status) {
  const value = String(status || "").toLowerCase();
  if (value === "completed" || value === "paid" || value === "success" || value === "settlement") {
    return "completed";
  }
  if (value === "expired") {
    return "expired";
  }
  if (value === "failed" || value === "deny") {
    return "failed";
  }
  return "canceled";
}

function formatTopup(topup) {
  return {
    id: topup.id,
    userId: topup.userId,
    orderId: topup.orderId,
    amount: topup.amount,
    fee: topup.fee,
    totalPayment: topup.totalPayment,
    paymentMethod: topup.paymentMethod,
    paymentNumber: topup.paymentNumber,
    status: topup.status,
    credited: Boolean(topup.credited),
    expiredAt: topup.expiredAt,
    createdAt: topup.createdAt,
    completedAt: topup.completedAt
  };
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const topupId = String(payload?.topupId || "").trim();
  if (!topupId) {
    return NextResponse.json({ message: "ID top up wajib dikirim." }, { status: 400 });
  }

  const db = await readDb();
  const existingTopup = db.topups.find((item) => item.id === topupId && item.userId === user.id);
  if (!existingTopup) {
    return NextResponse.json({ message: "Data top up tidak ditemukan." }, { status: 404 });
  }

  if (existingTopup.status !== "pending") {
    return NextResponse.json({ message: "Hanya invoice pending yang bisa dibatalkan." }, { status: 400 });
  }

  let cancelResult;
  try {
    cancelResult = await cancelPakasirTransaction({
      orderId: existingTopup.orderId,
      amount: existingTopup.amount
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || "pakasir",
        message: error?.message || "Gagal membatalkan transaksi top up."
      },
      { status: error?.status || 502 }
    );
  }

  const normalizedStatus = normalizeCancelStatus(cancelResult?.status);
  const result = await updateDb((mutableDb) => {
    const topup = mutableDb.topups.find((item) => item.id === topupId && item.userId === user.id);
    if (!topup) {
      return { error: "Top up sudah tidak tersedia.", status: 404 };
    }

    if (topup.status !== "pending") {
      return { error: "Invoice tidak lagi pending, silakan refresh status.", status: 400 };
    }

    topup.status = normalizedStatus;
    topup.completedAt = topup.completedAt || new Date().toISOString();

    return { topup: formatTopup(topup) };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json({
    message: normalizedStatus === "canceled" ? "Invoice berhasil dibatalkan." : "Status invoice diperbarui.",
    topup: result.topup
  });
}
