import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDbReadonly } from "@/lib/db";

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function resolveTimestamp(value) {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function resolveLimit(request) {
  const searchParams = new URL(request.url).searchParams;
  const rawLimit = Math.floor(Number(searchParams.get("limit")));
  if (!Number.isFinite(rawLimit) || rawLimit <= 0) {
    return 10;
  }

  return Math.min(30, rawLimit);
}

function isCompletedTopup(topup) {
  if (!topup || typeof topup !== "object") {
    return false;
  }

  if (topup.credited) {
    return true;
  }

  const normalizedStatus = String(topup.status || "").trim().toLowerCase();
  return (
    normalizedStatus === "completed" ||
    normalizedStatus === "success" ||
    normalizedStatus === "settlement" ||
    normalizedStatus === "paid"
  );
}

function resolveDisplayName(userRecord, userId) {
  const rawName = String(userRecord?.name || "").trim();
  if (rawName) {
    const normalized = rawName
      .replace(/\s+/g, " ")
      .split(" ")
      .filter(Boolean)
      .slice(0, 4)
      .join(" ");

    const masked = normalized
      .split(" ")
      .map((part) => {
        const value = String(part || "");
        if (value.length <= 1) {
          return "*";
        }
        if (value.length === 2) {
          return `${value[0]}*`;
        }
        return `${value[0]}${"*".repeat(Math.min(3, value.length - 2))}${value[value.length - 1]}`;
      })
      .join(" ");

    return masked || "User";
  }

  const idSuffix = String(userId || "").slice(-6).toUpperCase();
  return `User ${idSuffix || "-"}`;
}

function ensureLeaderboardEntry(map, usersById, userId) {
  const normalizedUserId = String(userId || "").trim();
  if (!normalizedUserId) {
    return null;
  }

  const userRecord = usersById.get(normalizedUserId);
  if (!userRecord) {
    return null;
  }

  if (String(userRecord.role || "").toLowerCase() === "admin") {
    return null;
  }

  if (!map.has(normalizedUserId)) {
    map.set(normalizedUserId, {
      userId: normalizedUserId,
      name: resolveDisplayName(userRecord, normalizedUserId),
      totalOrders: 0,
      totalOrderAmount: 0,
      totalDeposits: 0,
      totalDeposit: 0,
      lastActivityAt: 0
    });
  }

  return map.get(normalizedUserId);
}

function buildRanking({ users = [], purchases = [], topups = [] }) {
  const usersById = new Map(
    users
      .filter((user) => user && typeof user === "object" && String(user.id || "").trim())
      .map((user) => [String(user.id), user])
  );

  const statsByUser = new Map();

  purchases.forEach((purchase) => {
    const entry = ensureLeaderboardEntry(statsByUser, usersById, purchase?.userId);
    if (!entry) {
      return;
    }

    entry.totalOrders += 1;
    entry.totalOrderAmount += toPositiveInteger(purchase?.price);
    entry.lastActivityAt = Math.max(
      entry.lastActivityAt,
      resolveTimestamp(purchase?.updatedAt || purchase?.createdAt)
    );
  });

  topups.forEach((topup) => {
    if (!isCompletedTopup(topup)) {
      return;
    }

    const entry = ensureLeaderboardEntry(statsByUser, usersById, topup?.userId);
    if (!entry) {
      return;
    }

    entry.totalDeposits += 1;
    entry.totalDeposit += toPositiveInteger(topup?.amount);
    entry.lastActivityAt = Math.max(
      entry.lastActivityAt,
      resolveTimestamp(topup?.completedAt || topup?.updatedAt || topup?.createdAt)
    );
  });

  return Array.from(statsByUser.values())
    .filter((entry) => entry.totalOrders > 0 || entry.totalDeposit > 0)
    .sort((a, b) => {
      return (
        b.totalOrders - a.totalOrders ||
        b.totalDeposit - a.totalDeposit ||
        b.totalOrderAmount - a.totalOrderAmount ||
        b.lastActivityAt - a.lastActivityAt ||
        a.name.localeCompare(b.name, "id")
      );
    })
    .map((entry, index) => ({
      ...entry,
      rank: index + 1
    }));
}

export async function GET(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const limit = resolveLimit(request);
  const db = await readDbReadonly();
  const rankedUsers = buildRanking({
    users: Array.isArray(db.users) ? db.users : [],
    purchases: Array.isArray(db.purchases) ? db.purchases : [],
    topups: Array.isArray(db.topups) ? db.topups : []
  });

  const currentUserStat = rankedUsers.find((entry) => entry.userId === currentUser.id) || null;
  const leaderboard = rankedUsers.slice(0, limit).map((entry) => ({
    rank: entry.rank,
    name: entry.name,
    totalOrders: entry.totalOrders,
    totalDeposits: entry.totalDeposits,
    totalDeposit: entry.totalDeposit,
    isCurrentUser: entry.userId === currentUser.id
  }));

  return NextResponse.json({
    leaderboard,
    currentUser: currentUserStat
      ? {
          rank: currentUserStat.rank,
          name: currentUserStat.name,
          totalOrders: currentUserStat.totalOrders,
          totalDeposits: currentUserStat.totalDeposits,
          totalDeposit: currentUserStat.totalDeposit
        }
      : null
  });
}
