import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { getReferralBonusAmount, normalizeReferralBonusAmount, normalizeReferralReward } from "@/lib/referral";
import { getSiteSettingsFromDb } from "@/lib/site-settings";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

function buildReferralPayload(db) {
  const users = Array.isArray(db.users) ? db.users : [];
  const userMap = new Map(users.map((user) => [user.id, user]));
  const rewards = (Array.isArray(db.referralRewards) ? db.referralRewards : [])
    .map(normalizeReferralReward)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .map((reward) => {
      const referrer = userMap.get(reward.referrerId);
      const referredUser = userMap.get(reward.referredUserId);
      return {
        ...reward,
        referrerName: referrer?.name || reward.referrerName || "User",
        referrerEmail: referrer?.email || reward.referrerEmail || "",
        referredUserName: referredUser?.name || reward.referredUserName || "User",
        referredUserEmail: referredUser?.email || reward.referredUserEmail || ""
      };
    });

  const referrerCount = new Set(rewards.map((reward) => reward.referrerId).filter(Boolean)).size;
  const totalBonus = rewards.reduce((sum, reward) => sum + (Number(reward.bonusAmount) || 0), 0);

  return {
    referralBonusAmount: getReferralBonusAmount(db),
    rewards,
    summary: {
      rewardCount: rewards.length,
      referrerCount,
      totalBonus
    }
  };
}

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  const db = await readDb();
  return NextResponse.json(buildReferralPayload(db));
}

export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const referralBonusAmount = normalizeReferralBonusAmount(payload?.referralBonusAmount);
  const result = await updateDb((db) => {
    db.siteSettings = {
      ...getSiteSettingsFromDb(db),
      referralBonusAmount,
      updatedAt: new Date().toISOString()
    };
    return buildReferralPayload(db);
  });

  return NextResponse.json({
    message: "Bonus referral berhasil disimpan.",
    ...result
  });
}
