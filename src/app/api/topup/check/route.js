import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getPakasirTransactionDetail } from "@/lib/pakasir";
import { readDb, updateDb } from "@/lib/db";
import { 
  extractAdminOnlyTelegramIds, 
  extractChannelTargets,
  sendTelegramMessage, 
  notifyAdmins, 
  notifyChannels,
  TelegramTemplates 
} from "@/lib/telegram-bot";
import { getRequestMetadata } from "@/lib/request-metadata";
import { applyReferralBonusForTopup } from "@/lib/referral";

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
  const requestMetadata = getRequestMetadata(request);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const topupId = String(payload?.topupId || "").trim();
  console.log("[TopupCheck] Incoming topup status check request.", {
    userId: user.id,
    topupId
  });
  if (!topupId) {
    return NextResponse.json({ message: "ID top up wajib dikirim." }, { status: 400 });
  }

  const db = await readDb();
  const existingTopup = db.topups.find((item) => item.id === topupId && item.userId === user.id);
  if (!existingTopup) {
    return NextResponse.json({ message: "Data top up tidak ditemukan." }, { status: 404 });
  }

  let detail;
  try {
    detail = await getPakasirTransactionDetail({
      orderId: existingTopup.orderId,
      amount: existingTopup.amount
    });
  } catch (error) {
    console.error("[TopupCheck] Failed to fetch payment gateway status.", {
      userId: user.id,
      topupId,
      source: error?.source || "pakasir",
      error: error?.message || String(error)
    });
    return NextResponse.json(
      {
        source: error?.source || "pakasir",
        message: error?.message || "Gagal cek status transaksi ke payment gateway."
      },
      { status: error?.status || 502 }
    );
  }

  const normalizedStatus = normalizeStatus(detail.status);
  const result = await updateDb((mutableDb) => {
    const topup = mutableDb.topups.find((item) => item.id === topupId && item.userId === user.id);
    if (!topup) {
      return { error: "Top up sudah tidak tersedia.", status: 404 };
    }

    const userRecord = mutableDb.users.find((item) => item.id === user.id);
    if (!userRecord) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    topup.status = normalizedStatus;
    if (detail.paymentNumber) {
      topup.paymentNumber = detail.paymentNumber;
    }
    if (detail.paymentMethod) {
      topup.paymentMethod = normalizePaymentMethod(detail.paymentMethod, topup.paymentMethod);
    }
    if (detail.expiredAt) {
      topup.expiredAt = detail.expiredAt;
    }

    let telegramNotification = null;

    if (normalizedStatus === "completed" && !topup.credited && !topup.notified) {
      userRecord.balance = Math.max(0, (Number(userRecord.balance) || 0) + (Number(topup.amount) || 0));
      topup.credited = true;
      topup.notified = true;
      topup.completedAt = detail.completedAt || new Date().toISOString();
      const referralReward = applyReferralBonusForTopup(mutableDb, {
        topup,
        user: userRecord,
        source: "topup-check"
      });
      telegramNotification = {
        topupId,
        userName: userRecord.name || "User",
        userTelegramId: String(userRecord.telegramId || "").trim(),
        adminTelegramIds: extractAdminOnlyTelegramIds(mutableDb),
        channelTargets: extractChannelTargets(mutableDb),
        amount: topup.amount,
        method: (topup.paymentMethod || "Unknown").toUpperCase(),
        referralReward
      };
    }

    return {
      userBalance: userRecord.balance,
      topup: formatTopup(topup),
      telegramNotification
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  if (result?.telegramNotification) {
    const notification = result.telegramNotification;
    console.log("[TopupCheck] Topup completed. Sending Telegram notifications.", {
      topupId: notification.topupId,
      userHasTelegram: Boolean(notification.userTelegramId),
      adminRecipientCount: notification.adminTelegramIds.length
    });

    try {
      if (notification.userTelegramId) {
        await sendTelegramMessage(
          notification.userTelegramId,
          TelegramTemplates.depositSuccess(notification.userName, notification.amount, notification.method),
          {
            context: `topup-success-user:${notification.topupId}`,
            requestMetadata
          }
        );
        console.log("[TopupCheck] User deposit notification finished.", {
          topupId: notification.topupId
        });
      } else {
        console.log("[TopupCheck] User has no linked Telegram chat. Skipping deposit notification.", {
          topupId: notification.topupId
        });
      }

      await notifyAdmins(
        notification.adminTelegramIds,
        TelegramTemplates.adminDepositNotify(notification.userName, notification.amount, notification.method),
        {
          context: `topup-success-admin:${notification.topupId}`,
          requestMetadata
        }
      );

      await notifyChannels(
        notification.channelTargets,
        TelegramTemplates.channelDepositNotify(notification.userName, notification.amount),
        {
          context: `topup-success-channel:${notification.topupId}`,
          requestMetadata
        }
      );
    } catch (error) {
      console.error("[TopupCheck] Failed to send deposit Telegram notifications.", {
        topupId: notification.topupId,
        error: error?.message || String(error)
      });
    }
  } else {
    console.log("[TopupCheck] No Telegram notification to send for this topup.", {
      topupId,
      status: result?.topup?.status || normalizedStatus,
      credited: result?.topup?.credited || false
    });
  }

  console.log("[TopupCheck] Request finished.", {
    topupId,
    status: result?.topup?.status || "unknown"
  });

  return NextResponse.json({
    message: result.topup.status === "completed" ? "Pembayaran sudah berhasil." : "Status pembayaran diperbarui.",
    topup: result.topup,
    userBalance: result.userBalance
  });
}
