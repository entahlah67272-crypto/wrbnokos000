import { maskTelegramPhone } from "@/lib/telegram-identity";

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

const WAITING_STATUSES = new Set(["waiting", "pending", "active", "processing", "process"]);
const COMPLETED_STATUSES = new Set(["completed", "complete", "done", "finished", "success", "sukses"]);
const CANCELED_STATUSES = new Set(["canceled", "cancelled", "cancel"]);
const FAILED_STATUSES = new Set(["failed", "error", "expired", "timeout"]);

const SYSTEM_INSTRUCTION_PHRASES = [
  "silahkan copy",
  "daftarkan number",
  "daftarkan nomor",
  "menunggu otp",
  "waiting for sms",
  "belum ada sms",
  "belum ada pesan",
  "sedang diproses",
  "harap tunggu",
  "please wait"
];

const SYSTEM_INSTRUCTION_EXACT = [
  "menunggu",
  "waiting",
  "pending",
  "processing",
  "active",
  "process"
];

function isSystemInstructionMessage(text) {
  const normalized = normalizeText(text);
  if (!normalized) return false;

  if (SYSTEM_INSTRUCTION_EXACT.includes(normalized)) {
    return true;
  }

  for (const phrase of SYSTEM_INSTRUCTION_PHRASES) {
    if (normalized.includes(phrase)) {
      return true;
    }
  }

  if (normalized.includes("copy") && normalized.includes("daftarkan")) {
    return true;
  }

  if ((normalized.includes("number") || normalized.includes("nomor")) && normalized.includes("menunggu")) {
    return true;
  }

  return false;
}

export function extractOtpCodeFromMessage(value) {
  const text = String(value || "").trim();
  if (!text) {
    return "";
  }

  // Jika pesan jelas-jelas merupakan instruksi dari sistem (provider manapun), 
  // JANGAN ambil angka darinya.
  if (isSystemInstructionMessage(text)) {
    return "";
  }

  const directMatch = text.match(/\b(\d{4,8})\b/);
  if (directMatch?.[1]) {
    return directMatch[1];
  }

  const groupedMatches = text.match(/\d(?:[\s-]?\d){3,7}/g) || [];
  for (const candidate of groupedMatches) {
    const digits = candidate.replace(/\D/g, "");
    if (digits.length >= 4 && digits.length <= 8) {
      return digits;
    }
  }

  return "";  
}

export function hasWaitingOtpText(value) {
  const normalized = normalizeText(value);
  if (!normalized) {
    return false;
  }

  // Jika ini adalah instruksi sistem, PASTI sedang 'waiting'
  if (isSystemInstructionMessage(normalized)) {
    return true;
  }

  // Jika mengandung angka dan BUKAN instruksi, kemungkinan besar ini adalah SMS OTP asli
  if (/\d/.test(normalized) && normalized.length < 50) {
     const waitingKeywords = ["menunggu", "waiting", "pending", "belum", "processing"];
     const hasKeyword = waitingKeywords.some(k => normalized.includes(k));
     if (!hasKeyword) return false;
  }

  return (
    SYSTEM_INSTRUCTION_EXACT.includes(normalized) || 
    normalized === "belum"
  );
}

export function normalizeOrderStatus(status) {
  const normalized = normalizeText(status);
  if (normalized === "received") {
    return "received";
  }
  if (COMPLETED_STATUSES.has(normalized)) {
    return "completed";
  }
  if (CANCELED_STATUSES.has(normalized)) {
    return "canceled";
  }
  if (FAILED_STATUSES.has(normalized)) {
    return "failed";
  }
  if (WAITING_STATUSES.has(normalized)) {
    return "waiting";
  }
  return "waiting";
}

export function getResolvedOtpCode(value) {
  const directOtp = extractOtpCodeFromMessage(value?.otpCode);
  if (directOtp) {
    return directOtp;
  }

  if (hasWaitingOtpText(value?.sms)) {
    return "";
  }

  return extractOtpCodeFromMessage(value?.sms);
}

export function getEffectivePurchaseStatus(value) {
  const normalizedStatus = normalizeOrderStatus(value?.status);
  const normalizedSource = normalizeText(value?.source);
  if (normalizedStatus === "canceled" || normalizedStatus === "failed") {
    return normalizedStatus;
  }

  const resolvedOtpCode = getResolvedOtpCode(value);
  
  // Jika ada OTP, status jadi received
  if (resolvedOtpCode && normalizedStatus !== "completed" && normalizedStatus !== "canceled" && normalizedStatus !== "failed") {
    return "received";
  }

  // Jika status received tapi tidak ada OTP dan isinya masih waiting text, kembalikan ke waiting
  if (normalizedStatus === "received" && !resolvedOtpCode && hasWaitingOtpText(value?.sms)) {
    return "waiting";
  }

  return normalizedStatus;
}

export function normalizePurchaseRecord(value) {
  const purchase = value && typeof value === "object" ? value : {};
  const rawSms = String(purchase.sms || "").trim();
  const rawNumberMasked = String(purchase.numberMasked || purchase.phoneNumberMasked || "").trim();
  const otpCode = getResolvedOtpCode(purchase);
  const status = getEffectivePurchaseStatus({
    ...purchase,
    otpCode
  });

  const isWaiting = status === "waiting" || (!otpCode && hasWaitingOtpText(rawSms));
  const defaultWaitingMsg = "Silahkan copy dan daftarkan number! Menunggu OTP...";

  let sms = rawSms;
  if (otpCode && (!sms || hasWaitingOtpText(sms))) {
    sms = `Kode OTP: ${otpCode}`;
  } else if (isWaiting && (!sms || hasWaitingOtpText(sms))) {
    sms = defaultWaitingMsg;
  }

  const result = {
    ...purchase,
    status,
    otpCode,
    sms,
    twoFactorPassword: purchase.twoFactorPassword || "",
    numberMasked: rawNumberMasked,
    phoneNumberMasked: rawNumberMasked,
    telegramIdMasked: String(purchase.telegramIdMasked || "").trim(),
    telegramIdDigits: Math.max(0, Math.floor(Number(purchase.telegramIdDigits) || 0))
  };

  return result;
}

export function isNoktelPurchase(value) {
  return normalizeText(value?.source) === "noktel" || Number(value?.serverId) === 7;
}

export function getPurchaseDisplayNumber(value) {
  const purchase = value && typeof value === "object" ? value : {};
  const number = String(purchase.number || "").trim();
  if (!isNoktelPurchase(purchase)) {
    return number;
  }

  return String(purchase.numberMasked || purchase.phoneNumberMasked || "").trim() || maskTelegramPhone(number);
}

export function sanitizePurchaseForUser(value) {
  const purchase = normalizePurchaseRecord(value);
  if (!isNoktelPurchase(purchase)) {
    return purchase;
  }

  const displayNumber = getPurchaseDisplayNumber(purchase);
  return {
    ...purchase,
    number: displayNumber,
    numberMasked: displayNumber,
    phoneNumberMasked: displayNumber
  };
}

export function isPendingPurchase(value) {
  return WAITING_STATUSES.has(getEffectivePurchaseStatus(value));
}
