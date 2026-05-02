import { getPakasirTransactionDetail } from "@/lib/pakasir";
import { applyReferralBonusForTopup } from "@/lib/referral";
import { 
  extractAdminOnlyTelegramIds, 
  extractChannelTargets,
  notifyAdmins, 
  notifyChannels,
  sendTelegramMessage, 
  TelegramTemplates 
} from "@/lib/telegram-bot";

function normalizeStatus(status) {
  const value = String(status || "").toLowerCase();

  if (value === "completed" || value === "success" || value === "settlement" || value === "paid") {
    return "completed";
  }

  if (value === "expired") {
    return "expired";
  }

  if (value === "cancelled" || value === "canceled") {
    return "canceled";
  }

  if (value === "failed" || value === "deny") {
    return "failed";
  }

  return "pending";
}

function normalizePaymentMethod(value, fallback) {
  const normalized = String(value || fallback || "").trim().toLowerCase();
  if (normalized === "cimb_va") {
    return "cimb_niaga_va";
  }
  return normalized || fallback;
}

async function sendTopupNotifications(mutableDb, topup, userRecord) {
  const topupId = String(topup.id || topup.orderId || "unknown").trim();
  const method = String(topup.paymentMethod || "Unknown").toUpperCase();
  const requestMetadata = topup.requestMetadata || null;

  console.log("[AUTO-TOPUP] Sending Telegram notifications.", {
    topupId,
    userHasTelegram: Boolean(String(userRecord?.telegramId || "").trim())
  });

  if (userRecord?.telegramId) {
    await sendTelegramMessage(
      userRecord.telegramId,
      TelegramTemplates.depositSuccess(userRecord.name || "User", topup.amount, method),
      {
        context: `auto-topup-user:${topupId}`,
        requestMetadata
      }
    );
    console.log("[AUTO-TOPUP] User deposit notification finished.", {
      topupId
    });
  } else {
    console.log("[AUTO-TOPUP] User has no linked Telegram chat. Skipping deposit notification.", {
      topupId
    });
  }

  await notifyAdmins(
    extractAdminOnlyTelegramIds(mutableDb),
    TelegramTemplates.adminDepositNotify(userRecord?.name || "User", topup.amount, method),
    {
      context: `auto-topup-admin:${topupId}`,
      requestMetadata
    }
  );

  await notifyChannels(
    extractChannelTargets(mutableDb),
    TelegramTemplates.channelDepositNotify(userRecord?.name || "User", topup.amount),
    {
      context: `auto-topup-channel:${topupId}`,
      requestMetadata
    }
  );
}

export async function autoCheckPendingTopups() {
  const { readDbReadonly, updateDb } = await import("@/lib/db");
  const db = await readDbReadonly();
  
  const now = new Date();
  const pendingTopups = db.topups.filter(t => t && String(t.status || "").toLowerCase() === "pending");
  
  if (pendingTopups.length === 0) {
    return { checkedCount: 0, updatedCount: 0, creditedCount: 0, notificationCount: 0 };
  }

  console.log(`[AUTO-TOPUP] Checking ${pendingTopups.length} pending topups...`);
  
  // 1. Fetch statuses for all pending topups OUTSIDE of updateDb lock
  const updates = [];
  for (const topup of pendingTopups) {
    if (topup.expiredAt && new Date(topup.expiredAt) < now) {
      updates.push({ id: topup.id, orderId: topup.orderId, status: "expired" });
      continue;
    }

    try {
      // Add a small timeout/retry for the provider call itself
      const detail = await Promise.race([
        getPakasirTransactionDetail({
          orderId: topup.orderId,
          amount: topup.amount
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Provider timeout")), 15_000))
      ]);

      updates.push({
        id: topup.id,
        orderId: topup.orderId,
        status: normalizeStatus(detail.status),
        paymentMethod: detail.paymentMethod ? normalizePaymentMethod(detail.paymentMethod, topup.paymentMethod) : topup.paymentMethod,
        paymentNumber: detail.paymentNumber || topup.paymentNumber,
        expiredAt: detail.expiredAt || topup.expiredAt,
        completedAt: detail.completedAt,
        rawDetail: detail
      });
    } catch (error) {
      console.error(`[AUTO-TOPUP] Error fetching status for ${topup.id || topup.orderId}:`, error.message);
    }
  }

  if (updates.length === 0) {
    return { checkedCount: pendingTopups.length, updatedCount: 0, creditedCount: 0, notificationCount: 0 };
  }

  // 2. Apply updates inside updateDb lock
  return await updateDb(async (mutableDb) => {
    let updatedCount = 0;
    let creditedCount = 0;
    let notificationCount = 0;

    for (const update of updates) {
      const topup = mutableDb.topups.find(t => t.id === update.id || (t.orderId && t.orderId === update.orderId));
      if (!topup || String(topup.status || "").toLowerCase() !== "pending") continue;

      const nextStatus = update.status;
      const hasStatusChange = nextStatus !== topup.status;
      const hasPaymentChange =
        update.paymentMethod !== topup.paymentMethod ||
        update.paymentNumber !== topup.paymentNumber ||
        update.expiredAt !== topup.expiredAt;

      if (hasStatusChange || hasPaymentChange) {
        topup.status = nextStatus;
        topup.paymentMethod = update.paymentMethod || topup.paymentMethod;
        topup.paymentNumber = update.paymentNumber || topup.paymentNumber;
        topup.expiredAt = update.expiredAt || topup.expiredAt;
        updatedCount++;
        console.log(`[AUTO-TOPUP] Updated topup ${topup.id || topup.orderId} to ${nextStatus}`);
      }

      if (nextStatus === "completed" && !topup.credited && !topup.notified) {
        const userRecord = mutableDb.users.find((item) => item?.id === topup.userId);
        if (userRecord) {
          userRecord.balance = Math.max(0, (Number(userRecord.balance) || 0) + (Number(topup.amount) || 0));
          topup.credited = true;
          topup.notified = true;
          topup.completedAt = update.completedAt || new Date().toISOString();
          applyReferralBonusForTopup(mutableDb, {
            topup,
            user: userRecord,
            source: "auto-topup"
          });
          creditedCount++;
          console.log(`[AUTO-TOPUP] Credited topup ${topup.id || topup.orderId} to user ${userRecord.id}`);

          try {
            await sendTopupNotifications(mutableDb, topup, userRecord);
            notificationCount++;
          } catch (error) {
            console.error(`[AUTO-TOPUP] Notification error for ${topup.id}:`, error.message);
          }
        }
      }
    }

    return {
      checkedCount: pendingTopups.length,
      updatedCount,
      creditedCount,
      notificationCount
    };
  });
}
