import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getOceanSimOrderStatus } from "@/lib/oceansim";
import { getOtpCepatOrderStatus } from "@/lib/otpcepat";
import { getJasaOtpOrderStatus } from "@/lib/jasaotp";
import { getOceanMainOrderStatus } from "@/lib/oceansim-main";
import { getRuangOtpIndoOrderStatus } from "@/lib/ruangotp-indo";
import { getRumahOtpOrderStatus } from "@/lib/rumahotp";
import { getNoktelOrderStatus } from "@/lib/noktel";
import { getOtpinstanOrderStatus } from "@/lib/otpinstan";
import { getJasaOtpV1OrderStatus } from "@/lib/jasaotp-v1";
import { readDb, updateDb } from "@/lib/db";
import { getResolvedOtpCode, normalizePurchaseRecord, sanitizePurchaseForUser } from "@/lib/purchase-status";
import { isWithinDedupeWindow } from "@/lib/notification-dedupe";
import { 
  extractAdminOnlyTelegramIds, 
  extractChannelTargets,
  sendTelegramMessage, 
  notifyAdmins, 
  notifyChannels,
  TelegramTemplates 
} from "@/lib/telegram-bot";
import { getRequestMetadata } from "@/lib/request-metadata";

const statusThrottleCache = new Map();
const DEFAULT_STATUS_THROTTLE_MS = 4_000;
const OTP_NOTIFICATION_DEDUPE_MS = 20 * 60 * 1000;

function shouldSetCompletedAt(status) {
  return status === "received" || status === "completed";
}

function getStatusThrottleMs() {
  const configured = Math.floor(Number(process.env.NOKOS_STATUS_THROTTLE_MS));
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_STATUS_THROTTLE_MS;
}

function buildStatusThrottleKey({ userId, sourceKey, orderId }) {
  return `${String(userId)}:${String(sourceKey || "unknown").toLowerCase()}:${String(orderId).trim()}`;
}

function checkStatusThrottle(key) {
  const now = Date.now();
  const ttl = getStatusThrottleMs();
  const lastTime = Number(statusThrottleCache.get(key) || 0);

  if (lastTime > 0) {
    const elapsed = now - lastTime;
    if (elapsed < ttl) {
      return {
        throttled: true,
        retryAfterMs: ttl - elapsed
      };
    }
  }

  statusThrottleCache.set(key, now);
  if (statusThrottleCache.size > 5000) {
    for (const [cacheKey, cacheTime] of statusThrottleCache.entries()) {
      if (now - Number(cacheTime || 0) > ttl * 4) {
        statusThrottleCache.delete(cacheKey);
      }
    }
  }

  return {
    throttled: false,
    retryAfterMs: 0
  };
}

export async function GET(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }
  const requestMetadata = getRequestMetadata(request);

  const { searchParams } = new URL(request.url);
  const orderId = String(searchParams.get("orderId") || "").trim();
  console.log("[PurchaseStatus] Incoming status check request.", {
    userId: user.id,
    orderId
  });
  if (!orderId) {
    return NextResponse.json({ message: "Order id wajib diisi." }, { status: 400 });
  }

  const db = await readDb();
  const existingPurchase = db.purchases.find((item) => String(item.orderId) === orderId && item.userId === user.id);
  if (!existingPurchase) {
    return NextResponse.json({ message: "Order tidak ditemukan." }, { status: 404 });
  }

  let statusData;
  const sourceKey = String(existingPurchase.source || "").toLowerCase();
  const throttleKey = buildStatusThrottleKey({
    userId: user.id,
    sourceKey,
    orderId
  });
  const throttle = checkStatusThrottle(throttleKey);
  if (throttle.throttled) {
    console.log("[PurchaseStatus] Request throttled.", {
      userId: user.id,
      orderId,
      retryAfterMs: throttle.retryAfterMs
    });
    return NextResponse.json({
      message: "Request terlalu cepat, tunggu sebentar sebelum cek ulang.",
      purchase: sanitizePurchaseForUser(existingPurchase),
      throttled: true,
      retryAfterMs: throttle.retryAfterMs
    });
  }

  try {
    if (sourceKey === "otpcepat") {
      statusData = await getOtpCepatOrderStatus(orderId);
    } else if (sourceKey === "jasaotp") {
      statusData = await getJasaOtpOrderStatus(orderId);
    } else if (sourceKey === "oceansim") {
      statusData = await getOceanMainOrderStatus(orderId);
    } else if (sourceKey === "ruangotpindo") {
      statusData = await getRuangOtpIndoOrderStatus(orderId);
    } else if (sourceKey === "rumahotp") {
      statusData = await getRumahOtpOrderStatus(orderId);
    } else if (sourceKey === "noktel") {
      statusData = await getNoktelOrderStatus(orderId);
    } else if (sourceKey === "otpinstan") {
      statusData = await getOtpinstanOrderStatus(orderId);
    } else if (sourceKey === "jasaotpv1") {
      statusData = await getJasaOtpV1OrderStatus(orderId);
    } else {
      statusData = await getOceanSimOrderStatus(orderId);
    }
  } catch (error) {
    console.error("[PurchaseStatus] Failed to fetch provider status.", {
      userId: user.id,
      orderId,
      source: error?.source || sourceKey || "unknown",
      error: error?.message || String(error)
    });
    return NextResponse.json(
      {
        source: error?.source || sourceKey || "otpcepat",
        message: error?.message || "Gagal mengambil status order."
      },
      { status: error?.status || 502 }
    );
  }

  const result = await updateDb((nextDb) => {
    const purchase = nextDb.purchases.find((item) => String(item.orderId) === orderId && item.userId === user.id);
    if (!purchase) {
      return { error: "Order tidak ditemukan.", status: 404 };
    }

    const oldOtp = getResolvedOtpCode(purchase);

    purchase.number = statusData.number || purchase.number;
    purchase.numberMasked = String(statusData.numberMasked || statusData.phoneNumberMasked || purchase.numberMasked || "").trim();
    purchase.phoneNumberMasked = String(statusData.phoneNumberMasked || statusData.numberMasked || purchase.phoneNumberMasked || "").trim();
    purchase.status = statusData.status || purchase.status || "waiting";
    purchase.sms = String(statusData.sms || purchase.sms || "").trim();
    purchase.otpCode = String(statusData.otpCode || purchase.otpCode || "").trim();
    if (statusData.twoFactorPassword) {
      purchase.twoFactorPassword = statusData.twoFactorPassword;
    }
    if (statusData.telegramIdMasked) {
      purchase.telegramIdMasked = String(statusData.telegramIdMasked || "").trim();
    }
    if (statusData.telegramIdDigits) {
      purchase.telegramIdDigits = Math.max(0, Math.floor(Number(statusData.telegramIdDigits) || 0));
    }
    Object.assign(purchase, normalizePurchaseRecord(purchase));
    purchase.updatedAt = new Date().toISOString();

    if (!purchase.completedAt && shouldSetCompletedAt(purchase.status)) {
      purchase.completedAt = purchase.updatedAt;
    }

    let telegramNotification = null;

    // Trigger Telegram notification if OTP is newly received
    if (purchase.otpCode && purchase.otpCode !== oldOtp) {
      const dedupeKey = `${String(orderId || purchase.orderId || purchase.id || "")}:${purchase.otpCode}`;
      const isDuplicate = isWithinDedupeWindow({
        namespace: "otp-status-route",
        key: dedupeKey,
        ttlMs: OTP_NOTIFICATION_DEDUPE_MS
      });

      purchase.otpNotified = true;
      purchase.lastOtpNotifiedCode = purchase.otpCode;
      purchase.lastOtpNotifiedAt = new Date().toISOString();

      if (isDuplicate) {
        return { purchase, telegramNotification: null };
      }

      const userRecord = nextDb.users.find((u) => u.id === user.id);
      const appName = purchase.serviceName || purchase.serviceCode || "Aplikasi";
      telegramNotification = {
        orderId,
        appName,
        userName: userRecord?.name || "User",
        userTelegramId: String(userRecord?.telegramId || "").trim(),
        adminTelegramIds: extractAdminOnlyTelegramIds(nextDb),
        channelTargets: extractChannelTargets(nextDb),
        number: purchase.number,
        otpCode: purchase.otpCode,
        country: purchase.country
      };
    }

    return { purchase, telegramNotification };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  if (result?.telegramNotification) {
    const notification = result.telegramNotification;
    console.log("[PurchaseStatus] OTP changed. Sending Telegram notifications.", {
      orderId: notification.orderId,
      userHasTelegram: Boolean(notification.userTelegramId),
      adminRecipientCount: notification.adminTelegramIds.length
    });

    try {
      if (notification.userTelegramId) {
        await sendTelegramMessage(
          notification.userTelegramId,
          TelegramTemplates.otpReceived(
            notification.appName,
            notification.number,
            notification.otpCode,
            notification.country
          ),
          {
            context: `purchase-otp-user:${notification.orderId}`,
            requestMetadata
          }
        );
        console.log("[PurchaseStatus] User OTP notification finished.", {
          orderId: notification.orderId
        });
      } else {
        console.log("[PurchaseStatus] User has no linked Telegram chat. Skipping user OTP notification.", {
          orderId: notification.orderId
        });
      }

      await notifyAdmins(
        notification.adminTelegramIds,
        TelegramTemplates.adminOtpNotify(
          notification.userName,
          notification.appName,
          notification.number,
          notification.otpCode,
          notification.country
        ),
        {
          context: `purchase-otp-admin:${notification.orderId}`,
          requestMetadata
        }
      );

      await notifyChannels(
        notification.channelTargets,
        TelegramTemplates.channelOtpNotify(
          notification.appName,
          notification.number,
          notification.otpCode,
          notification.country
        ),
        {
          context: `purchase-otp-channel:${notification.orderId}`,
          requestMetadata
        }
      );
    } catch (error) {
      console.error("[PurchaseStatus] Failed to send OTP Telegram notifications.", {
        orderId: notification.orderId,
        error: error?.message || String(error)
      });
    }
  } else {
    console.log("[PurchaseStatus] No new OTP notification to send.", {
      orderId,
      status: result?.purchase?.status || existingPurchase.status
    });
  }

  console.log("[PurchaseStatus] Request finished.", {
    orderId,
    status: result?.purchase?.status || "unknown"
  });

  return NextResponse.json({
    message: "Status order diperbarui.",
    purchase: sanitizePurchaseForUser(result.purchase)
  });
}
