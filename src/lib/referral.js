import { generateId } from "@/lib/security";

const REFERRAL_CODE_MAX_LENGTH = 24;

function text(value) {
  return String(value || "").trim();
}

function toAmount(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function normalizeReferralCode(value) {
  return text(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, REFERRAL_CODE_MAX_LENGTH);
}

export function normalizeReferralBonusAmount(value) {
  return toAmount(value);
}

export function getReferralBonusAmount(source) {
  return normalizeReferralBonusAmount(source?.siteSettings?.referralBonusAmount ?? source?.referralBonusAmount);
}

function getExistingCodes(users, excludeUserId = "") {
  const exclude = text(excludeUserId);
  return new Set(
    (Array.isArray(users) ? users : [])
      .filter((user) => !exclude || user?.id !== exclude)
      .map((user) => normalizeReferralCode(user?.referralCode))
      .filter(Boolean)
  );
}

function buildReferralCodeBase(user) {
  const namePart = normalizeReferralCode(user?.name || user?.email || "USER").slice(0, 6) || "USER";
  const idPart = normalizeReferralCode(user?.id).slice(-4);
  return `${namePart}${idPart}`.slice(0, 12);
}

export function createUniqueReferralCode(user, users = []) {
  const existingCodes = getExistingCodes(users, user?.id);
  const base = buildReferralCodeBase(user);

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const code = normalizeReferralCode(`${base}${suffix}`);
    if (code && !existingCodes.has(code)) {
      return code;
    }
  }

  return normalizeReferralCode(`REF${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`);
}

export function ensureUserReferralCode(user, users = []) {
  if (!user || typeof user !== "object") {
    return false;
  }

  const normalizedCode = normalizeReferralCode(user.referralCode);
  const existingCodes = getExistingCodes(users, user.id);
  if (normalizedCode && !existingCodes.has(normalizedCode)) {
    if (user.referralCode !== normalizedCode) {
      user.referralCode = normalizedCode;
      return true;
    }
    return false;
  }

  user.referralCode = createUniqueReferralCode(user, users);
  return true;
}

export function findReferrerByCode(users, code) {
  const normalizedCode = normalizeReferralCode(code);
  if (!normalizedCode) {
    return null;
  }

  return (Array.isArray(users) ? users : []).find(
    (user) => normalizeReferralCode(user?.referralCode) === normalizedCode
  ) || null;
}

export function normalizeReferralReward(value) {
  const reward = value && typeof value === "object" ? value : {};
  return {
    id: text(reward.id),
    referrerId: text(reward.referrerId),
    referrerName: text(reward.referrerName),
    referrerEmail: text(reward.referrerEmail),
    referredUserId: text(reward.referredUserId),
    referredUserName: text(reward.referredUserName),
    referredUserEmail: text(reward.referredUserEmail),
    referralCode: normalizeReferralCode(reward.referralCode),
    topupId: text(reward.topupId),
    topupOrderId: text(reward.topupOrderId),
    topupAmount: Math.max(0, Math.floor(Number(reward.topupAmount) || 0)),
    bonusAmount: Math.max(0, Math.floor(Number(reward.bonusAmount) || 0)),
    status: text(reward.status) || "credited",
    source: text(reward.source),
    createdAt: text(reward.createdAt) || new Date().toISOString()
  };
}

export function applyReferralBonusForTopup(db, { topup, user, source = "topup" } = {}) {
  if (!db || !topup || !user || topup.referralBonusApplied || topup.referralRewardId) {
    return null;
  }

  const referrerId = text(user.referredBy);
  if (!referrerId || referrerId === user.id) {
    return null;
  }

  const bonusAmount = getReferralBonusAmount(db);
  if (bonusAmount <= 0) {
    return null;
  }

  const referrer = (Array.isArray(db.users) ? db.users : []).find((item) => item?.id === referrerId);
  if (!referrer || String(referrer.status || "active").toLowerCase() === "suspended") {
    return null;
  }

  if (!Array.isArray(db.referralRewards)) {
    db.referralRewards = [];
  }

  const topupId = text(topup.id);
  const topupOrderId = text(topup.orderId);
  const existingReward = db.referralRewards.find(
    (reward) => text(reward.topupId) === topupId || (topupOrderId && text(reward.topupOrderId) === topupOrderId)
  );

  if (existingReward) {
    topup.referralBonusApplied = true;
    topup.referralRewardId = existingReward.id;
    topup.referralBonusAmount = existingReward.bonusAmount;
    return null;
  }

  referrer.balance = Math.max(0, Math.floor(Number(referrer.balance) || 0) + bonusAmount);
  referrer.updatedAt = new Date().toISOString();
  referrer.referralStats = {
    totalRewards: Math.max(0, Math.floor(Number(referrer.referralStats?.totalRewards) || 0)) + 1,
    totalBonus: Math.max(0, Math.floor(Number(referrer.referralStats?.totalBonus) || 0)) + bonusAmount,
    lastRewardAt: new Date().toISOString()
  };

  const reward = normalizeReferralReward({
    id: generateId("ref_reward"),
    referrerId: referrer.id,
    referrerName: referrer.name || "",
    referrerEmail: referrer.email || "",
    referredUserId: user.id,
    referredUserName: user.name || "",
    referredUserEmail: user.email || "",
    referralCode: user.referredByCode || referrer.referralCode || "",
    topupId,
    topupOrderId,
    topupAmount: topup.amount,
    bonusAmount,
    status: "credited",
    source,
    createdAt: new Date().toISOString()
  });

  db.referralRewards.unshift(reward);
  topup.referralBonusApplied = true;
  topup.referralRewardId = reward.id;
  topup.referralBonusAmount = bonusAmount;

  return reward;
}
