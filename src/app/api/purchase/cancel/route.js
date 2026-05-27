import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { setOtpCepatOrderStatus } from "@/lib/otpcepat";
import { setOceanSimOrderStatus } from "@/lib/oceansim";
import { setJasaOtpOrderStatus } from "@/lib/jasaotp";
import { setOceanMainOrderStatus } from "@/lib/oceansim-main";
import { setRuangOtpIndoOrderStatus } from "@/lib/ruangotp-indo";
import { setRumahOtpOrderStatus } from "@/lib/rumahotp";
import { setNoktelOrderStatus } from "@/lib/noktel";
import { setOtpinstanOrderStatus } from "@/lib/otpinstan";
import { setJasaOtpV1OrderStatus } from "@/lib/jasaotp-v1";
import { getEffectivePurchaseStatus, sanitizePurchaseForUser } from "@/lib/purchase-status";

const WAITING_STATUSES = new Set(["waiting", "pending", "active"]);
const CANCELED_STATUSES = new Set(["canceled", "cancelled"]);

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

  const orderId = String(payload?.orderId || "").trim();
  if (!orderId) {
    return NextResponse.json({ message: "Order id wajib diisi." }, { status: 400 });
  }

  const db = await readDb();
  const existingPurchase = db.purchases.find((item) => String(item.orderId) === orderId && item.userId === user.id);
  if (!existingPurchase) {
    return NextResponse.json({ message: "Order tidak ditemukan." }, { status: 404 });
  }

  const normalizedStatus = getEffectivePurchaseStatus(existingPurchase);
  if (!WAITING_STATUSES.has(normalizedStatus) && !CANCELED_STATUSES.has(normalizedStatus)) {
    return NextResponse.json({ message: "Order ini tidak bisa dibatalkan." }, { status: 400 });
  }

  let providerCancelResult = null;
  const sourceKey = String(existingPurchase.source || "").toLowerCase();
  if (!CANCELED_STATUSES.has(normalizedStatus)) {
    try {
      if (sourceKey === "otpcepat") {
        providerCancelResult = await setOtpCepatOrderStatus(orderId, "cancel");
      } else if (sourceKey === "jasaotp") {
        providerCancelResult = await setJasaOtpOrderStatus(orderId, "cancel");
      } else if (sourceKey === "oceansim") {
        providerCancelResult = await setOceanMainOrderStatus(orderId, "cancel");
      } else if (sourceKey === "ruangotpindo") {
        providerCancelResult = await setRuangOtpIndoOrderStatus(orderId, "cancel");
      } else if (sourceKey === "rumahotp") {
        providerCancelResult = await setRumahOtpOrderStatus(orderId, "cancel");
      } else if (sourceKey === "noktel") {
        providerCancelResult = await setNoktelOrderStatus(orderId, "cancel");
      } else if (sourceKey === "otpinstan") {
        providerCancelResult = await setOtpinstanOrderStatus(orderId, "cancel");
      } else if (sourceKey === "jasaotpv1") {
        providerCancelResult = await setJasaOtpV1OrderStatus(orderId, "cancel");
      } else {
        providerCancelResult = await setOceanSimOrderStatus(orderId, "cancel");
      }
    } catch (error) {
      return NextResponse.json(
        {
          source: error?.source || sourceKey || "otpcepat",
          message: error?.message || "Gagal membatalkan order ke provider."
        },
        { status: error?.status || 502 }
      );
    }
  }

  const result = await updateDb((nextDb) => {
    const purchase = nextDb.purchases.find((item) => String(item.orderId) === orderId && item.userId === user.id);
    if (!purchase) {
      return { error: "Order tidak ditemukan.", status: 404 };
    }

    const userRecord = nextDb.users.find((item) => item.id === user.id);
    if (!userRecord) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    const now = new Date().toISOString();
    purchase.status = "canceled";
    purchase.updatedAt = now;
    purchase.completedAt = purchase.completedAt || now;
    purchase.canceledAt = now;

    let refundedAmount = 0;
    if (!purchase.refundedAt) {
      refundedAmount = Math.max(0, Math.floor(Number(purchase.price) || 0));
      if (refundedAmount > 0) {
        // Ensure balance never becomes negative
        userRecord.balance = Math.max(0, (Number(userRecord.balance) || 0) + refundedAmount);
      }

      purchase.refundedAt = now;
      purchase.refundAmount = refundedAmount;
      purchase.refundReason = "otp_cancel";
    }

    return {
      purchase,
      balance: Number(userRecord.balance) || 0,
      refundedAmount
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  const fallbackRefundText =
    result.refundedAmount > 0
      ? ` Order dibatalkan dan saldo dikembalikan ${result.refundedAmount.toLocaleString("id-ID")}.`
      : " Order dibatalkan.";
  const providerMessage = String(providerCancelResult?.message || "").trim();

  return NextResponse.json({
    message: providerMessage || `Cancel OTP berhasil.${fallbackRefundText}`,
    purchase: sanitizePurchaseForUser(result.purchase),
    balance: result.balance,
    refundedAmount: result.refundedAmount
  });
}
