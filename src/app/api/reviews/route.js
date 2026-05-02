import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";

function clampRating(value) {
  const amount = Math.floor(Number(value));
  if (!Number.isFinite(amount)) {
    return 0;
  }
  return Math.max(0, Math.min(5, amount));
}

function maskReviewerName(name) {
  const source = String(name || "").trim() || "Pengguna";
  const words = source.split(/\s+/).filter(Boolean);

  return words
    .map((word) => {
      const first = word[0] || "*";
      const tailLength = Math.min(5, Math.max(1, word.length - 1));
      return `${first}${"*".repeat(tailLength)}`;
    })
    .join(" ");
}

function getReviewTimestamp(review) {
  return review.ratingAt || review.updatedAt || review.createdAt || "";
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limitRaw = Math.floor(Number(searchParams.get("limit")));
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(limitRaw, 80)) : 12;

    const db = await readDb();
    const usersById = new Map((db.users || []).map((user) => [String(user.id), user]));

    const rawReviews = (db.purchases || [])
      .filter((item) => clampRating(item.rating) > 0)
      .sort((a, b) => new Date(getReviewTimestamp(b)).getTime() - new Date(getReviewTimestamp(a)).getTime());

    const seenIds = new Set();
    const reviews = [];

    for (const item of rawReviews) {
      const uniqueId = item.orderId || item.id;
      if (!uniqueId || seenIds.has(String(uniqueId))) continue;
      seenIds.add(String(uniqueId));

      if (reviews.length >= limit) break;
      
      const user = usersById.get(String(item.userId));
      const rating = clampRating(item.rating);
      const comment = String(item.ratingComment || "").trim();

      reviews.push({
        id: uniqueId,
        reviewer: maskReviewerName(user?.name),
        country: String(item.country || "-"),
        provider: String(item.provider || "any"),
        serviceId: String(item.serviceId || "-"),
        rating,
        comment,
        createdAt: getReviewTimestamp(item)
      });
    }

    return NextResponse.json({
      reviews
    });
  } catch (error) {
    console.error("[REVIEWS-API] Error loading reviews:", error?.message || String(error));
    // Return empty array instead of error to prevent breaking the page
    return NextResponse.json({
      reviews: []
    }, { status: 200 });
  }
}

