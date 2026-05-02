import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createPakasirTransaction } from "@/lib/pakasir";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { getTopupMethod } from "@/lib/topup-methods";
import { readDb, updateDb } from "@/lib/db";
import { getSiteSettingsFromDb } from "@/lib/site-settings";
import { generateId } from "@/lib/security";
import { extractAdminOnlyTelegramIds, notifyAdmins, TelegramTemplates } from "@/lib/telegram-bot";
import { getRequestMetadata } from "@/lib/request-metadata";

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

function isObjectRecord(value) {
  return Boolean(value && typeof value === "object");
}

function normalizePaymentMethod(value, fallback) {
  const normalized = String(value || fallback || "").trim().toLowerCase();
  if (normalized === "cimb_va") {
    return "cimb_niaga_va";
  }
  return normalized || fallback;
}

function createOrderId(userId) {
  const dateCode = new Date().toISOString().replaceAll(/[-:T.Z]/g, "").slice(0, 14);
  const userCode = userId.slice(-6).toUpperCase();
  const randomCode = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `TOPUP-${dateCode}-${userCode}-${randomCode}`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const db = await readDb();
  const dbTopups = Array.isArray(db.topups) ? db.topups.filter(isObjectRecord) : [];
  const hasExpiredPendingTopup = dbTopups.some((item) => {
    if (item.userId !== user.id || item.status !== "pending" || !item.expiredAt) {
      return false;
    }

    return new Date(item.expiredAt) < new Date();
  });

  const latestDb = hasExpiredPendingTopup
    ? await updateDb((mutableDb) => {
        if (!Array.isArray(mutableDb.topups)) {
          mutableDb.topups = [];
        }

        const now = new Date();
        mutableDb.topups.forEach((item) => {
          if (
            isObjectRecord(item) &&
            item.userId === user.id &&
            item.status === "pending" &&
            item.expiredAt &&
            new Date(item.expiredAt) < now
          ) {
            item.status = "expired";
          }
        });
        return mutableDb;
      })
    : db;

  const topups = (Array.isArray(latestDb.topups) ? latestDb.topups : [])
    .filter((item) => isObjectRecord(item) && item.userId === user.id)
    .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
    .map(formatTopup);

  return NextResponse.json({ topups });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }
  const requestMetadata = getRequestMetadata(request);

  // Check if pengguna akunnnya di suspend
  if (String(user.status || "").toLowerCase() === "suspended") {
    return NextResponse.json(
      {
        message: `Akun Anda telah disuspend. ${user.suspensionReason || "Hubungi dukungan pelanggan untuk informasi lebih lanjut."}`
      },
      { status: 403 }
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const amount = Math.floor(Number(payload?.amount));
  const methodId = String(payload?.method || "").trim();
  const method = getTopupMethod(methodId);

  if (!method) {
    return NextResponse.json({ message: "Metode pembayaran tidak didukung." }, { status: 400 });
  }

  if (!Number.isFinite(amount) || amount < 5000) {
    return NextResponse.json({ message: "Minimal isi saldo adalah Rp5.000." }, { status: 400 });
  }

  const currentDb = await readDb();
  const maintenanceResponse = getMaintenanceResponse(currentDb, user);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  const siteSettings = getSiteSettingsFromDb(currentDb);
  const methodWithFee = getTopupMethod(methodId, siteSettings.language, siteSettings);
  const adminFee = Number(methodWithFee?.fee) || 0;
  const totalWithAdminFee = amount + adminFee;

  const orderId = createOrderId(user.id);

  let payment;
  try {
    payment = await createPakasirTransaction({
      method: method.id,
      orderId,
      amount: totalWithAdminFee
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || "pakasir",
        message: error?.message || "Gagal membuat transaksi top up ke payment gateway."
      },
      { status: error?.status || 502 }
    );
  }

  const createdTopup = await updateDb((db) => {
    if (!Array.isArray(db.topups)) {
      db.topups = [];
    }

    const topup = {
      id: generateId("topup"),
      userId: user.id,
      orderId: payment.orderId || orderId,
      amount: Math.floor(payment.amount || amount),
      fee: Math.floor(payment.fee || 0),
      totalPayment: Math.floor(payment.totalPayment || amount),
      paymentMethod: normalizePaymentMethod(payment.paymentMethod, method.id),
      paymentNumber: payment.paymentNumber || "",
      status: "pending",
      credited: false,
      expiredAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      requestMetadata,
      createdAt: new Date().toISOString(),
      completedAt: null
    };

    db.topups.unshift(topup);
    return { topup: formatTopup(topup), adminTelegramIds: extractAdminOnlyTelegramIds(db) };
  });

  // Notify Admins
  try {
    notifyAdmins(
      createdTopup.adminTelegramIds,
      TelegramTemplates.adminNewTopupNotify(
        user.name || "User",
        createdTopup.topup.amount,
        createdTopup.topup.paymentMethod,
        createdTopup.topup.orderId || createdTopup.topup.id
      ),
      { context: `topup_new:${createdTopup.topup.id}`, requestMetadata }
    );
  } catch (err) {
    console.error("[Topup] Admin notification error:", err);
  }

  return NextResponse.json({
    message: "Invoice top up berhasil dibuat.",
    topup: createdTopup.topup
  });
}
