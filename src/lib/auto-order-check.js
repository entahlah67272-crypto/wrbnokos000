/**
 * Automatic Order Status Checking and Auto-Cancel/Refund System
 * Checks OTP status from providers and automatically cancels/refunds orders older than 5 minutes
 */

import { getOceanSimOrderStatus, setOceanSimOrderStatus } from "@/lib/oceansim";
import { getOtpCepatOrderStatus, setOtpCepatOrderStatus } from "@/lib/otpcepat";
import { getOceanMainOrderStatus, setOceanMainOrderStatus } from "@/lib/oceansim-main";
import { getJasaOtpOrderStatus, setJasaOtpOrderStatus } from "@/lib/jasaotp";
import { getRuangOtpOrderStatus, setRuangOtpOrderStatus, clearAutoCancelTimer } from "@/lib/ruangotp";
import { getRumahOtpOrderStatus, setRumahOtpOrderStatus } from "@/lib/rumahotp";
import { getJasaOtpV1OrderStatus, setJasaOtpV1OrderStatus } from "@/lib/jasaotp-v1";
import { getVirtuSimOrderStatus, setVirtuSimOrderStatus } from "@/lib/virtusim";
import { getNoktelOrderStatus, setNoktelOrderStatus } from "@/lib/noktel";
import { getOtpinstanOrderStatus, setOtpinstanOrderStatus } from "@/lib/otpinstan";
import { isPendingPurchase, normalizePurchaseRecord } from "@/lib/purchase-status";
import { isWithinDedupeWindow } from "@/lib/notification-dedupe";
import { 
  extractAdminOnlyTelegramIds, 
  extractChannelTargets,
  notifyAdmins, 
  notifyChannels,
  sendTelegramMessage, 
  TelegramTemplates 
} from "@/lib/telegram-bot";

const AUTO_CANCEL_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const COMPLETED_STATUSES = new Set(["received", "completed"]);
const OTP_NOTIFICATION_DEDUPE_MS = 20 * 60 * 1000;

function toPositiveTimestamp(value) {
  const timestamp = Math.floor(Number(value));
  return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0;
}

function ensureOrderCreatedAtMs(order, nowMs) {
  const createdAtMs = toPositiveTimestamp(order?.createdAtMs);
  if (createdAtMs) {
    return {
      createdAtMs,
      initialized: false
    };
  }

  order.createdAtMs = nowMs;
  return {
    createdAtMs: nowMs,
    initialized: true
  };
}

async function sendOtpNotifications(mutableDb, order) {
  const user = mutableDb.users.find((item) => item?.id === order.userId);
  const appName = order.serviceName || order.serviceId || "Aplikasi";
  const contextOrderId = String(order.orderId || order.id || "unknown").trim();
  const requestMetadata = order.requestMetadata || null;

  console.log("[AUTO-CHECK] Sending OTP Telegram notifications.", {
    orderId: contextOrderId,
    userHasTelegram: Boolean(String(user?.telegramId || "").trim())
  });

  if (user?.telegramId) {
    await sendTelegramMessage(
      user.telegramId,
      TelegramTemplates.otpReceived(appName, order.number, order.otpCode, order.country),
      {
        context: `auto-check-otp-user:${contextOrderId}`,
        requestMetadata
      }
    );
  }

  await notifyAdmins(
    extractAdminOnlyTelegramIds(mutableDb),
    TelegramTemplates.adminOtpNotify(user?.name || "User", appName, order.number, order.otpCode, order.country),
    {
      context: `auto-check-otp-admin:${contextOrderId}`,
      requestMetadata
    }
  );

  await notifyChannels(
    extractChannelTargets(mutableDb),
    TelegramTemplates.channelOtpNotify(appName, order.number, order.otpCode, order.country),
    {
      context: `auto-check-otp-channel:${contextOrderId}`,
      requestMetadata
    }
  );
}

/**
 * Get order status from the appropriate provider
 */
async function getOrderStatusFromProvider(order) {
  const sourceKey = String(order.source || "").toLowerCase();

  try {
    if (sourceKey === "otpcepat") {
      return await getOtpCepatOrderStatus(order.orderId);
    } else if (sourceKey === "jasaotp") {
      return await getJasaOtpOrderStatus(order.orderId);
    } else if (sourceKey === "oceansim") {
      return await getOceanMainOrderStatus(order.orderId);
    } else if (sourceKey === "ruangotp") {
      return await getRuangOtpOrderStatus(order.orderId);
    } else if (sourceKey === "rumahotp") {
      return await getRumahOtpOrderStatus(order.orderId);
    } else if (sourceKey === "virtusim") {
      return await getVirtuSimOrderStatus(order.orderId);
    } else if (sourceKey === "jasaotpv1") {
      return await getJasaOtpV1OrderStatus(order.orderId);
    } else if (sourceKey === "noktel") {
      return await getNoktelOrderStatus(order.orderId);
    } else if (sourceKey === "otpinstan") {
      return await getOtpinstanOrderStatus(order.orderId);
    } else {
      // Default to OceanSim
      return await getOceanSimOrderStatus(order.orderId);
    }
  } catch (error) {
    const errorMessage = String(error.message || "").toLowerCase();
    const isNotFound = 
      errorMessage.includes("tidak ditemukan") || 
      errorMessage.includes("tidak ada") || 
      errorMessage.includes("not found") ||
      errorMessage.includes("invalid order");

    if (isNotFound) {
      console.warn(`[AUTO-CHECK] Order ${order.orderId} from ${sourceKey} not found. Returning canceled status.`);
      return {
        orderId: order.orderId,
        status: "canceled",
        sms: "Order not found on provider.",
        otpCode: ""
      };
    }

    console.error(`[AUTO-CHECK] Error checking order ${order.orderId} from ${sourceKey}:`, error.message);
    return null;
  }
}

/**
 * Cancel order at the provider
 */
async function cancelOrderAtProvider(order) {
  const sourceKey = String(order.source || "").toLowerCase();

  try {
    if (sourceKey === "otpcepat") {
      return await setOtpCepatOrderStatus(order.orderId, "cancel");
    } else if (sourceKey === "jasaotp") {
      return await setJasaOtpOrderStatus(order.orderId, "cancel");
    } else if (sourceKey === "oceansim") {
      return await setOceanMainOrderStatus(order.orderId, "cancel");
    } else if (sourceKey === "ruangotp") {
      await setRuangOtpOrderStatus(order.orderId, "cancel");
      // Clear auto-cancel timer if order was manually cancelled
      clearAutoCancelTimer(order.orderId);
    } else if (sourceKey === "rumahotp") {
      return await setRumahOtpOrderStatus(order.orderId, "cancel");
    } else if (sourceKey === "virtusim") {
      return await setVirtuSimOrderStatus(order.orderId, "cancel");
    } else if (sourceKey === "jasaotpv1") {
      return await setJasaOtpV1OrderStatus(order.orderId, "cancel");
    } else if (sourceKey === "noktel") {
      return await setNoktelOrderStatus(order.orderId, "cancel");
    } else if (sourceKey === "otpinstan") {
      return await setOtpinstanOrderStatus(order.orderId, "cancel");
    } else {
      // Default to OceanSim
      return await setOceanSimOrderStatus(order.orderId, "cancel");
    }
  } catch (error) {
    console.error(`[AUTO-CHECK] Error canceling order ${order.orderId} at ${sourceKey}:`, error.message);
    throw error;
  }
}

/**
 * Auto-check OTP status for all pending orders
 * Updates order status based on provider response
 */
/**
 * Auto-check OTP status for all pending orders
 * Updates order status based on provider response
 */
export async function autoCheckOtpStatus() {
  const { readDbReadonly, updateDb } = await import("@/lib/db");
  const db = await readDbReadonly();
  
  const now = new Date();
  const pendingPurchases = db.purchases.filter(isPendingPurchase);
  
  if (pendingPurchases.length === 0) {
    return { checkedCount: 0, updatedCount: 0, notificationCount: 0 };
  }

  // console.log(`[AUTO-CHECK] Checking ${pendingPurchases.length} pending orders...`);
  
  // 1. Fetch statuses OUTSIDE of lock
  const updates = [];
  for (const order of pendingPurchases) {
    try {
      const providerStatus = await Promise.race([
        getOrderStatusFromProvider(order),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Provider timeout")), 15_000))
      ]);

      if (providerStatus) {
        updates.push({
          id: order.id,
          orderId: order.orderId,
          providerStatus
        });
      }
    } catch (error) {
       console.error(`[AUTO-CHECK] Error fetching status for ${order.orderId}:`, error.message);
    }
  }

  if (updates.length === 0) {
    return { checkedCount: pendingPurchases.length, updatedCount: 0, notificationCount: 0 };
  }

  // 2. Apply updates INSIDE lock
  return await updateDb(async (mutableDb) => {
    let updatedCount = 0;
    let notificationCount = 0;

    for (const update of updates) {
      const order = mutableDb.purchases.find(o => o.id === update.id || o.orderId === update.orderId);
      if (!order || !isPendingPurchase(order)) continue;

      const providerStatus = update.providerStatus;
      const currentOtpCode = String(order.otpCode || "").trim();
      
      const nextSnapshot = normalizePurchaseRecord({
        ...order,
        number: providerStatus.number || order.number,
        numberMasked: providerStatus.numberMasked || providerStatus.phoneNumberMasked || order.numberMasked || "",
        phoneNumberMasked: providerStatus.phoneNumberMasked || providerStatus.numberMasked || order.phoneNumberMasked || "",
        status: providerStatus.status || order.status,
        sms: String(providerStatus.sms || order.sms || "").trim(),
        otpCode: String(providerStatus.otpCode || order.otpCode || "").trim(),
        telegramIdMasked: providerStatus.telegramIdMasked || order.telegramIdMasked || "",
        telegramIdDigits: providerStatus.telegramIdDigits || order.telegramIdDigits || 0
      });
      const nextStatus = String(nextSnapshot.status || "").toLowerCase();
      const hasChange =
        nextSnapshot.status !== order.status ||
        nextSnapshot.number !== order.number ||
        nextSnapshot.numberMasked !== order.numberMasked ||
        nextSnapshot.phoneNumberMasked !== order.phoneNumberMasked ||
        nextSnapshot.sms !== order.sms ||
        nextSnapshot.otpCode !== order.otpCode ||
        nextSnapshot.telegramIdMasked !== order.telegramIdMasked ||
        nextSnapshot.telegramIdDigits !== order.telegramIdDigits;

      if (hasChange) {
        const previousStatus = String(order.status || "").toLowerCase();
        Object.assign(order, nextSnapshot);
        order.updatedAt = now.toISOString();
        
        if (!order.completedAt && COMPLETED_STATUSES.has(nextStatus)) {
          order.completedAt = order.updatedAt;
        }

        // AUTO-REFUND
        const isRefundableStatus = nextStatus === "canceled" || nextStatus === "failed" || nextStatus === "expired" || nextStatus === "timeout";
        if (isRefundableStatus && previousStatus !== nextStatus && !order.refundedAt) {
          const refundAmount = Math.max(0, Math.floor(Number(order.price) || 0));
          if (refundAmount > 0) {
            const user = mutableDb.users.find((u) => u.id === order.userId);
            if (user) {
              user.balance = Math.max(0, (Number(user.balance) || 0) + refundAmount);
              order.refundedAt = now.toISOString();
              order.refundAmount = refundAmount;
              order.canceledAt = order.canceledAt || now.toISOString();
              order.completedAt = order.completedAt || now.toISOString();
              console.log(`[AUTO-CHECK] Refunded ${refundAmount} for canceled order ${order.orderId}`);
            }
          }
        }

        updatedCount++;
        console.log(`[AUTO-CHECK] Updated order ${order.orderId} to ${nextStatus}`);

        const nextOtpCode = String(nextSnapshot.otpCode || "").trim();
        const hasNewOtp = nextOtpCode && nextOtpCode !== currentOtpCode;
        if (hasNewOtp) {
          const dedupeKey = `${String(order.orderId || order.id || "")}:${nextOtpCode}`;
          const isDuplicate = isWithinDedupeWindow({
            namespace: "otp-auto-check",
            key: dedupeKey,
            ttlMs: OTP_NOTIFICATION_DEDUPE_MS
          });

          order.otpNotified = true;
          order.lastOtpNotifiedCode = nextOtpCode;
          order.lastOtpNotifiedAt = now.toISOString();

          if (isDuplicate) {
            console.warn(`[AUTO-CHECK] OTP notification deduped for ${order.orderId}.`);
            continue;
          }

          try {
            await sendOtpNotifications(mutableDb, order);
            notificationCount++;
          } catch (error) {
            console.error(`[AUTO-CHECK] Notification error for ${order.orderId}:`, error.message);
          }
        }
      }
    }
    return { checkedCount: pendingPurchases.length, updatedCount, notificationCount };
  });
}

/**
 * Auto-cancel orders that are pending for more than 5 minutes
 * Automatically refunds the user's balance
 */
export async function autoCancelExpiredOrders() {
  const { readDbReadonly, updateDb } = await import("@/lib/db");
  const db = await readDbReadonly();
  
  const now = new Date();
  const nowMs = now.getTime();
  
  const candidates = db.purchases.filter(order => {
    if (!order || !order.orderId || !isPendingPurchase(order)) return false;
    const createdAtMs = toPositiveTimestamp(order.createdAtMs);
    if (!createdAtMs) return false; // Needs initialization first
    return (nowMs - createdAtMs) >= AUTO_CANCEL_TIMEOUT_MS;
  });

  if (candidates.length === 0) {
    // Check if we need to initialize timestamps for legacy orders
    const needsInit = db.purchases.some(o => isPendingPurchase(o) && !toPositiveTimestamp(o.createdAtMs));
    if (needsInit) {
       await updateDb(async (mutableDb) => {
         for (const o of mutableDb.purchases) {
           if (isPendingPurchase(o) && !toPositiveTimestamp(o.createdAtMs)) {
             o.createdAtMs = nowMs;
           }
         }
       });
    }
    return { canceledCount: 0, refundedTotal: 0 };
  }

  console.log(`[AUTO-CANCEL] Processing ${candidates.length} expired orders...`);

  // 1. Cancel at provider OUTSIDE of lock
  const cancelations = [];
  for (const order of candidates) {
    try {
      const providerCancelResult = await Promise.race([
        cancelOrderAtProvider(order),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Provider timeout")), 10_000))
      ]);
      
      if (providerCancelResult?.status !== false) {
        cancelations.push({ id: order.id, orderId: order.orderId });
      } else {
        console.warn(`[AUTO-CANCEL] Provider rejected cancel for ${order.orderId}`);
      }
    } catch (error) {
      console.error(`[AUTO-CANCEL] Error canceling ${order.orderId}:`, error.message);
    }
  }

  if (cancelations.length === 0) {
    return { canceledCount: 0, refundedTotal: 0 };
  }

  // 2. Apply cancelations INSIDE lock
  return await updateDb(async (mutableDb) => {
    let canceledCount = 0;
    let refundedTotal = 0;

    for (const cancel of cancelations) {
      const order = mutableDb.purchases.find(o => o.id === cancel.id || o.orderId === cancel.orderId);
      if (!order || !isPendingPurchase(order)) continue;

      order.status = "canceled";
      order.updatedAt = now.toISOString();
      order.completedAt = order.completedAt || now.toISOString();
      order.canceledAt = order.canceledAt || now.toISOString();
      canceledCount++;

      if (!order.refundedAt) {
        const refundAmount = Math.max(0, Math.floor(Number(order.price) || 0));
        if (refundAmount > 0) {
          const user = mutableDb.users.find((u) => u.id === order.userId);
          if (user) {
            user.balance = Math.max(0, (Number(user.balance) || 0) + refundAmount);
            order.refundedAt = now.toISOString();
            order.refundAmount = refundAmount;
            refundedTotal += refundAmount;
            console.log(`[AUTO-CANCEL] Auto-canceled and refunded ${order.orderId}`);
          }
        }
      }
    }
    return { canceledCount, refundedTotal };
  });
}

/**
 * Run both auto-check and auto-cancel operations
 */
export async function runAutoOrderOperations() {
  const checkResult = await autoCheckOtpStatus();
  const cancelResult = await autoCancelExpiredOrders();

  return {
    autoCheck: checkResult,
    autoCancel: cancelResult,
    timestamp: new Date().toISOString()
  };
}
