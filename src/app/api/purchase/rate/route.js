import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { updateDb } from "@/lib/db";
import { sanitizePurchaseForUser } from "@/lib/purchase-status";
import { sanitizeHtml, censorProfanity } from "@/lib/sanitization";
import {
  extractAdminOnlyTelegramIds,
  extractChannelTargets,
  notifyAdmins,
  notifyChannels,
  TelegramTemplates
} from "@/lib/telegram-bot";
import { getRequestMetadata } from "@/lib/request-metadata";

export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }
  const requestMetadata = getRequestMetadata(request);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const { orderId, rating, comment } = payload;
  if (!orderId) {
    return NextResponse.json({ message: "Order ID wajib diisi." }, { status: 400 });
  }

  const numericRating = Math.min(5, Math.max(1, Math.floor(Number(rating) || 0)));
  const sanitizedComment = sanitizeHtml(String(comment || "").trim().slice(0, 500));
  const safeComment = censorProfanity(sanitizedComment);

  let result;
  try {
    result = await updateDb((db) => {
      const purchase = db.purchases.find(p => String(p.orderId) === String(orderId) && p.userId === currentUser.id);
      if (!purchase) {
        throw new Error("Order tidak ditemukan atau bukan milik Anda.");
      }

      if (purchase.rating) {
        throw new Error("Anda sudah memberikan rating untuk order ini.");
      }

      if (purchase.status !== "completed" && purchase.status !== "received") {
        throw new Error("Hanya order yang selesai yang bisa diberi rating.");
      }

      purchase.rating = numericRating;
      purchase.ratingComment = safeComment;
      purchase.ratingAt = new Date().toISOString();

      return {
        purchase,
        adminTelegramIds: extractAdminOnlyTelegramIds(db),
        channelTargets: extractChannelTargets(db)
      };
    });
  } catch (error) {
    return NextResponse.json(
      { message: error?.message || "Rating tidak bisa diproses saat ini." },
      { status: 400 }
    );
  }

  try {
    const serviceName = result.purchase.serviceName || result.purchase.serviceId || "Layanan";
    void Promise.allSettled([
      notifyAdmins(
        result.adminTelegramIds,
        TelegramTemplates.adminReviewNotify(
          currentUser.name || "User",
          numericRating,
          safeComment,
          serviceName,
          result.purchase.orderId,
          result.purchase.country
        ),
        { context: `review:admin:${orderId}`, requestMetadata }
      ),
      notifyChannels(
        result.channelTargets,
        TelegramTemplates.channelReviewNotify(
          currentUser.name || "User",
          numericRating,
          safeComment,
          serviceName,
          result.purchase.country
        ),
        { context: `review:channel:${orderId}`, requestMetadata }
      )
    ]);
  } catch (err) {
    console.error("[Rate] Review notification error:", err);
  }

  return NextResponse.json({
    message: "Terima kasih atas rating Anda!",
    purchase: sanitizePurchaseForUser(result.purchase)
  });
}
