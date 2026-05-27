import { NextResponse } from "next/server";
import { updateDb } from "@/lib/db";
import { generateId } from "@/lib/security";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { resolveNokosServer } from "@/lib/nokos-server";
import { normalizePurchaseRecord } from "@/lib/purchase-status";
import { requireResellerApiAuth } from "@/lib/reseller-api";
import {
  buildInsufficientBalancePayload,
  normalizeOrderStatus,
  normalizeText,
  preparePurchaseContext,
  resolveChargeAmount,
  rollbackProviderOrder,
  shouldSetCompletedAt,
  toNonNegativeInteger,
  toPositiveInteger
} from "@/lib/reseller-purchase-core";

export async function POST(request) {
  const auth = await requireResellerApiAuth(request);
  if (auth.error) {
    return auth.error;
  }

  const maintenanceResponse = getMaintenanceResponse(auth.db, auth.userRecord);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const serverId = toPositiveInteger(payload?.serverId);
  const serviceId = String(payload?.serviceId || "").trim();
  const countryNumberId = toNonNegativeInteger(payload?.countryNumberId);
  const providerId = toPositiveInteger(payload?.providerId);
  const operatorId = normalizeText(payload?.operatorId);
  const expectedPrice = toPositiveInteger(payload?.expectedPrice);

  if (!serverId) {
    return NextResponse.json({ message: "Server wajib dipilih." }, { status: 400 });
  }
  if (!serviceId) {
    return NextResponse.json({ message: "Layanan wajib dipilih." }, { status: 400 });
  }
  if (countryNumberId < 0) {
    return NextResponse.json({ message: "Negara wajib dipilih." }, { status: 400 });
  }
  if (!operatorId) {
    return NextResponse.json({ message: "Operator wajib dipilih." }, { status: 400 });
  }

  const server = resolveNokosServer(serverId, auth.siteSettings);
  if (!server || Number(server.id) !== serverId) {
    return NextResponse.json({ message: "Server tidak valid atau sedang dinonaktifkan." }, { status: 400 });
  }

  let context;
  try {
    context = await preparePurchaseContext({
      server,
      serviceId,
      countryNumberId,
      providerId,
      operatorId,
      expectedPrice
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || server.key,
        message: error?.message || "Data order tidak valid."
      },
      { status: error?.status || 400 }
    );
  }

  const initialBalance = toPositiveInteger(auth.userRecord.balance);
  if (initialBalance < context.catalogPrice) {
    return NextResponse.json(buildInsufficientBalancePayload(initialBalance, context.catalogPrice), { status: 400 });
  }

  let orderResult;
  try {
    orderResult = await context.createOrder();
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || context.source || server.key,
        message: error?.message || "Gagal membuat order ke provider."
      },
      { status: error?.status || 502 }
    );
  }

  const orderId = String(orderResult?.orderId || "").trim();
  const chargeAmount = resolveChargeAmount(orderResult?.price, context.catalogPrice, context.expectedPrice);
  if (!orderId || !chargeAmount) {
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json(
      {
        source: context.source,
        message: "Response order dari provider tidak lengkap."
      },
      { status: 502 }
    );
  }

  let persistResult;
  try {
    persistResult = await updateDb((nextDb) => {
      const mutableUser = (Array.isArray(nextDb.users) ? nextDb.users : []).find((item) => item.id === auth.userRecord.id);
      if (!mutableUser) {
        return { error: "User tidak ditemukan.", status: 404 };
      }

      const existingPurchase = (Array.isArray(nextDb.purchases) ? nextDb.purchases : []).find((item) => {
        return item.userId === auth.userRecord.id && String(item.orderId) === orderId;
      });
      if (existingPurchase) {
        return {
          duplicate: true,
          purchase: existingPurchase,
          balance: toPositiveInteger(mutableUser.balance)
        };
      }

      const currentBalance = toPositiveInteger(mutableUser.balance);
      if (currentBalance < chargeAmount) {
        return {
          insufficientBalance: true,
          balance: currentBalance,
          requiredBalance: chargeAmount
        };
      }

      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      const normalizedStatus = normalizeOrderStatus(orderResult?.status);
      mutableUser.balance = currentBalance - chargeAmount;

      let purchase = {
        id: generateId("purchase"),
        userId: auth.userRecord.id,
        orderId,
        number: String(orderResult?.number || "").trim(),
        status: normalizedStatus,
        sms: String(orderResult?.sms || "").trim(),
        otpCode: String(orderResult?.otpCode || "").trim(),
        price: chargeAmount,
        originalPrice: chargeAmount,
        promoCode: null,
        source: context.source,
        serverId: context.serverId,
        server: context.server,
        serviceId: context.serviceId,
        serviceName: context.serviceName,
        countryNumberId: context.countryNumberId,
        country: context.country,
        providerId: context.providerId || 0,
        provider: context.operatorId,
        operatorId: context.operatorId,
        expectedPrice: context.expectedPrice || 0,
        createdAtMs: nowMs,
        createdAt: now,
        updatedAt: now,
        completedAt: shouldSetCompletedAt(normalizedStatus) ? now : null,
        canceledAt: null,
        refundedAt: null,
        refundAmount: 0,
        refundReason: ""
      };
      purchase = normalizePurchaseRecord(purchase);
      purchase.completedAt = shouldSetCompletedAt(purchase.status) ? now : null;

      if (!Array.isArray(nextDb.purchases)) {
        nextDb.purchases = [];
      }
      nextDb.purchases.unshift(purchase);

      return {
        purchase,
        balance: toPositiveInteger(mutableUser.balance)
      };
    });
  } catch {
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json(
      { message: "Gagal membuat order, silakan coba lagi." },
      { status: 500 }
    );
  }

  if (persistResult?.insufficientBalance) {
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json(
      buildInsufficientBalancePayload(persistResult.balance, persistResult.requiredBalance),
      { status: 400 }
    );
  }

  if (persistResult?.error) {
    await rollbackProviderOrder(context.source, orderId);
    return NextResponse.json({ message: persistResult.error }, { status: persistResult.status || 400 });
  }

  if (persistResult?.duplicate) {
    return NextResponse.json({
      message: "Order sudah tercatat sebelumnya.",
      purchase: persistResult.purchase,
      balance: persistResult.balance
    });
  }

  // Setup auto-cancel timer for ruangotp orders
  if (context?.setupAutoCancel && typeof context.setupAutoCancel === "function") {
    try {
      context.setupAutoCancel(orderId);
    } catch (error) {
      console.error(`[PURCHASE] Failed to setup auto-cancel timer for order ${orderId}:`, error.message);
      // Don't fail the response if timer setup fails
    }
  }

  return NextResponse.json(
    {
      message: "Order nomor berhasil dibuat.",
      purchase: persistResult.purchase,
      balance: persistResult.balance
    },
    { status: 201 }
  );
}
