import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";
import { readDb, updateDb, readDbReadonly } from "@/lib/db";
import { extractOtpCodeFromMessage } from "@/lib/purchase-status";
import { telegramLogout } from "@/lib/telegram-session";
import { getMaskedTelegramIdMeta, maskTelegramPhone } from "@/lib/telegram-identity";

const API_ID_DEFAULT = process.env.TELEGRAM_API_ID || 2040; // Default Telegram Android API ID
const API_HASH_DEFAULT = process.env.TELEGRAM_API_HASH || "b18441a1ff607e10a989891a5462e627"; // Default Telegram Android API Hash
const NOKTEL_SERVICE_ID = "telegram";
const NOKTEL_DEFAULT_COUNTRY_ID = 62;
const NOKTEL_DEFAULT_PRICE = 5000;
const NOKTEL_REUSE_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * Server 7 (Noktel) Handler
 * This implementation uses the 'telegram' (gramjs) library to fetch real OTP codes
 * directly from Telegram accounts.
 */

function toPositiveInteger(value, fallback = 0) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : fallback;
}

function getAccountSessionString(account) {
  return String(account?.sessionString || "").trim();
}

function isNoktelServiceSupported(serviceId) {
  const normalized = String(serviceId || "").trim().toLowerCase();
  return !normalized || normalized === NOKTEL_SERVICE_ID;
}

function isNoktelAccountActive(account) {
  const status = String(account?.status || "").trim().toLowerCase();

  if (account?.isActive === false || status === "inactive" || status === "disabled") {
    return false;
  }

  if (!getAccountSessionString(account)) {
    return false;
  }

  if (account?.isActive === true || status === "active") {
    return true;
  }

  return !status;
}

function getAccountCountryId(account) {
  return toPositiveInteger(account?.countryId ?? account?.numberId, NOKTEL_DEFAULT_COUNTRY_ID);
}

function getAccountPrice(account) {
  return toPositiveInteger(account?.price, NOKTEL_DEFAULT_PRICE);
}

function getAccountIsoCode(account) {
  const isoCode = String(account?.isoCode || "").trim().toLowerCase();
  return isoCode || "id";
}

function hasWaitingSession(db, accountId) {
  const waitingStatuses = new Set(["waiting", "pending", "active"]);
  return (db.telegramOtpSessions || []).some((session) => {
    return session?.accountId === accountId && waitingStatuses.has(String(session?.status || "").toLowerCase());
  });
}

function isAccountOnCooldown(account, nowMs = Date.now()) {
  const lastUsedAt = new Date(account?.lastUsedAt || "").getTime();
  if (!Number.isFinite(lastUsedAt)) {
    return false;
  }

  return nowMs - lastUsedAt < NOKTEL_REUSE_COOLDOWN_MS;
}

function matchesCountry(account, countryId) {
  const normalizedCountryId = toPositiveInteger(countryId);
  return !normalizedCountryId || getAccountCountryId(account) === normalizedCountryId;
}

function getActiveNoktelAccounts(db) {
  return (Array.isArray(db?.telegramAccounts) ? db.telegramAccounts : []).filter(isNoktelAccountActive);
}

function getAvailableNoktelAccounts(db, countryId = null) {
  const nowMs = Date.now();
  return getActiveNoktelAccounts(db)
    .filter((account) => matchesCountry(account, countryId))
    .filter((account) => !isAccountOnCooldown(account, nowMs))
    .filter((account) => !hasWaitingSession(db, account.id));
}

function getStoredNumberMasked(session, account) {
  return String(session?.numberMasked || "").trim() || maskTelegramPhone(session?.number || account?.phoneNumber);
}

function getStoredTelegramIdMeta(session, account) {
  const masked = String(session?.telegramIdMasked || "").trim();
  const digits = toPositiveInteger(session?.telegramIdDigits);
  if (masked && digits) {
    return {
      telegramIdMasked: masked,
      telegramIdDigits: digits
    };
  }

  const accountMeta = getMaskedTelegramIdMeta(account?.telegramId);
  return {
    telegramIdMasked: accountMeta.masked,
    telegramIdDigits: accountMeta.digits
  };
}

export async function getNoktelServices() {
  const db = await readDbReadonly();
  const availableAccounts = getAvailableNoktelAccounts(db);
  const prices = availableAccounts.map(getAccountPrice).filter((price) => price > 0);

  // Server 7 specifically provides Telegram accounts (Nokos)
  return [
    {
      serviceId: NOKTEL_SERVICE_ID,
      serviceName: "Telegram (Server 7)",
      category: "Telegram",
      isActive: true,
      stock: availableAccounts.length,
      price: prices.length ? Math.min(...prices) : NOKTEL_DEFAULT_PRICE,
      image: "/icon/telegram.webp"
    }
  ];
}

export async function getNoktelCountries(serviceId) {
  if (!isNoktelServiceSupported(serviceId)) {
    return [];
  }

  const db = await readDbReadonly();
  const accounts = getAvailableNoktelAccounts(db);
  
  // Group accounts by country/prefix to show available countries
  const countriesMap = new Map();
  
  accounts.forEach(acc => {
    const countryId = getAccountCountryId(acc);
    const country = String(acc.country || "Indonesia").trim() || "Indonesia";
    const key = String(countryId);
    const price = getAccountPrice(acc);

    if (!countriesMap.has(key)) {
      countriesMap.set(key, {
        id: countryId,
        numberId: countryId,
        name: country,
        prefix: String(acc.prefix || countryId),
        stockTotal: 0,
        pricelist: [{ providerId: 1, serverId: 7, stock: 0, rate: 0, price, available: true }],
        image: `https://flagcdn.com/w40/${getAccountIsoCode(acc)}.png`
      });
    }
    const c = countriesMap.get(key);
    c.stockTotal++;
    c.pricelist[0].stock++;
    c.pricelist[0].price = Math.min(toPositiveInteger(c.pricelist[0].price, price), price);
  });

  return Array.from(countriesMap.values());
}

export async function getNoktelProviders(countryId) {
  const accounts = await getNoktelAccounts(countryId);

  return accounts.map((account) => ({
    id: account.accountId,
    accountId: account.accountId,
    operatorId: account.accountId,
    name: account.telegramIdMasked
      ? `ID Telegram ${account.telegramIdMasked}`
      : "ID Telegram belum tersimpan",
    operatorName: account.telegramIdMasked
      ? `ID Telegram ${account.telegramIdMasked}`
      : "ID Telegram belum tersimpan",
    image: "/icon/telegram.webp",
    numberMasked: account.numberMasked,
    phoneNumberMasked: account.numberMasked,
    telegramIdMasked: account.telegramIdMasked,
    telegramIdDigits: account.telegramIdDigits,
    price: account.price,
    country: account.country,
    label: account.label,
    isAvailable: account.isAvailable
  }));
}

/**
 * Mendapatkan daftar akun Telegram yang tersedia untuk dipilih user
 * @param {number|string} countryId - ID negara untuk filter akun
 * @returns {Promise<Array>} Daftar akun dengan nomor Telegram dan harga
 */
export async function getNoktelAccounts(countryId) {
  const db = await readDbReadonly();
  // Filter berdasarkan country dan status availability
  const availableAccounts = getAvailableNoktelAccounts(db, countryId)
    .map(acc => {
      const telegramIdMeta = getMaskedTelegramIdMeta(acc.telegramId);
      const numberMasked = maskTelegramPhone(acc.phoneNumber);
      
      return {
        id: acc.id,
        accountId: acc.id,
        number: numberMasked,
        numberMasked,
        phoneNumberMasked: numberMasked,
        price: getAccountPrice(acc),
        country: String(acc.country || "Indonesia").trim(),
        label: String(acc.label || "").trim(),
        telegramIdMasked: telegramIdMeta.masked,
        telegramIdDigits: telegramIdMeta.digits,
        isAvailable: true
      };
    });

  return availableAccounts;
}

export async function createNoktelOrder({ countryId, serviceId, operatorId, accountId }) {
  if (!isNoktelServiceSupported(serviceId)) {
    throw new Error("Layanan Telegram Server 7 tidak valid.");
  }

  const normalizedOperatorId = String(operatorId || "").trim();
  const normalizedOperatorKey = normalizedOperatorId.toLowerCase();
  const selectedAccountId = String(
    accountId || (normalizedOperatorKey && normalizedOperatorKey !== NOKTEL_SERVICE_ID ? normalizedOperatorId : "")
  ).trim();

  if (normalizedOperatorId && normalizedOperatorKey !== NOKTEL_SERVICE_ID && !selectedAccountId) {
    throw new Error("Operator Server 7 tidak valid.");
  }

  const result = await updateDb(async (db) => {
    const nowMs = Date.now();

    let selectedAccount = null;

    // Jika user memilih account spesifik, gunakan itu
    if (selectedAccountId) {
      selectedAccount = (db.telegramAccounts || []).find(acc => 
        String(acc.id) === selectedAccountId && 
        isNoktelAccountActive(acc) &&
        matchesCountry(acc, countryId) &&
        !isAccountOnCooldown(acc, nowMs) &&
        !hasWaitingSession(db, acc.id)
      );

      if (!selectedAccount) {
        throw new Error("Akun Telegram yang dipilih tidak tersedia atau sedang digunakan.");
      }
    } else {
      // Auto-select: cari account pertama yang available
      selectedAccount = (db.telegramAccounts || []).find(acc =>
        isNoktelAccountActive(acc) &&
        matchesCountry(acc, countryId) &&
        !isAccountOnCooldown(acc, nowMs) &&
        !hasWaitingSession(db, acc.id)
      );

      if (!selectedAccount) {
        throw new Error("Stok akun Telegram (Server 7) sedang kosong. Silahkan coba lagi nanti.");
      }
    }

    const orderId = `NK7_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`.toUpperCase();
    const telegramIdMeta = getMaskedTelegramIdMeta(selectedAccount.telegramId);
    const numberMasked = maskTelegramPhone(selectedAccount.phoneNumber);
    
    // 2. Create session
    const session = {
      id: orderId,
      orderId: orderId,
      accountId: selectedAccount.id,
      number: selectedAccount.phoneNumber,
      numberMasked,
      telegramIdMasked: telegramIdMeta.masked,
      telegramIdDigits: telegramIdMeta.digits,
      status: "waiting",
      twoFactorPassword: selectedAccount.twoFactorPassword || "",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString() // 15 mins
    };

    if (!db.telegramOtpSessions) db.telegramOtpSessions = [];
    db.telegramOtpSessions.push(session);
    
    // Mark account as used
    selectedAccount.lastUsedAt = new Date().toISOString();

    return {
      orderId,
      number: selectedAccount.phoneNumber,
      numberMasked,
      phoneNumberMasked: numberMasked,
      accountId: selectedAccount.id,
      status: "waiting",
      sms: "Menunggu OTP dari Telegram...",
      otpCode: "",
      twoFactorPassword: selectedAccount.twoFactorPassword || "",
      telegramIdMasked: telegramIdMeta.masked,
      telegramIdDigits: telegramIdMeta.digits,
      providerName: telegramIdMeta.masked ? `ID Telegram ${telegramIdMeta.masked}` : "ID Telegram",
      price: getAccountPrice(selectedAccount),
      serverId: 7
    };
  });

  return result;
}

export async function getNoktelOrderStatus(orderId) {
  const db = await readDbReadonly();
  const session = (db.telegramOtpSessions || []).find(s => s.orderId === orderId);
  
  if (!session) {
    throw new Error("Order tidak ditemukan.");
  }

  const account = (db.telegramAccounts || []).find(acc => acc.id === session.accountId);
  if (!account) {
    const telegramIdMeta = getStoredTelegramIdMeta(session, null);
    const numberMasked = getStoredNumberMasked(session, null);
    return {
      orderId,
      number: session.number,
      numberMasked,
      phoneNumberMasked: numberMasked,
      status: "failed",
      sms: "Akun Telegram pengirim tidak ditemukan.",
      otpCode: "",
      twoFactorPassword: session.twoFactorPassword || "",
      telegramIdMasked: telegramIdMeta.telegramIdMasked,
      telegramIdDigits: telegramIdMeta.telegramIdDigits
    };
  }

  const telegramIdMeta = getStoredTelegramIdMeta(session, account);
  const numberMasked = getStoredNumberMasked(session, account);

  // If already received or expired, return from DB
  if (session.status !== "waiting" || new Date(session.expiresAt) < new Date()) {
    return {
      orderId,
      number: session.number,
      numberMasked,
      phoneNumberMasked: numberMasked,
      status: session.status,
      sms: session.sms || "",
      otpCode: session.otpCode || "",
      twoFactorPassword: session.twoFactorPassword || "",
      telegramIdMasked: telegramIdMeta.telegramIdMasked,
      telegramIdDigits: telegramIdMeta.telegramIdDigits
    };
  }

  // Poll Telegram
  try {
    const apiId = parseInt(account.apiId || API_ID_DEFAULT);
    const apiHash = account.apiHash || API_HASH_DEFAULT;
    const stringSession = new StringSession(account.sessionString || "");
    
    const client = new TelegramClient(stringSession, apiId, apiHash, {
      connectionRetries: 1,
    });

    await client.connect();
    
    // Get last 5 messages from "Telegram" (official ID is usually 777000)
    const messages = await client.getMessages(777000, { limit: 5 });
    
    let foundOtp = "";
    let foundSms = "";

    for (const msg of messages) {
      // Check if message is recent (within session time)
      const msgTime = msg.date * 1000;
      if (msgTime > new Date(session.createdAt).getTime()) {
        const text = msg.message || "";
        const otp = extractOtpCodeFromMessage(text);
        if (otp) {
          foundOtp = otp;
          foundSms = text;
          break;
        }
      }
    }

    await client.disconnect();

    if (foundOtp) {
      // Update session in DB
      await updateDb((nextDb) => {
        const s = nextDb.telegramOtpSessions.find(x => x.id === session.id);
        if (s) {
          s.status = "received";
          s.otpCode = foundOtp;
          s.sms = foundSms;
          s.updatedAt = new Date().toISOString();
        }
      });

      // Auto-logout dari akun Telegram setelah OTP diterima
      try {
        await telegramLogout(account.sessionString);
        console.log(`[NOKTEL] Auto-logout successful untuk akun ${session.number}`);
        
        // Update account status jadi inactive setelah logout
        await updateDb((nextDb) => {
          const acc = nextDb.telegramAccounts.find(x => x.id === account.id);
          if (acc) {
            acc.isActive = false;
            acc.status = "inactive";
            acc.lastUsedAt = new Date().toISOString();
          }
        });
      } catch (logoutError) {
        console.warn(`[NOKTEL] Auto-logout warning untuk akun ${session.number}:`, logoutError.message);
        // Continue anyway, OTP sudah diterima
      }

      return {
        orderId,
        number: session.number,
        numberMasked,
        phoneNumberMasked: numberMasked,
        status: "received",
        sms: foundSms,
        otpCode: foundOtp,
        twoFactorPassword: session.twoFactorPassword || "",
        telegramIdMasked: telegramIdMeta.telegramIdMasked,
        telegramIdDigits: telegramIdMeta.telegramIdDigits
      };
    }

    return {
      orderId,
      number: session.number,
      numberMasked,
      phoneNumberMasked: numberMasked,
      status: "waiting",
      sms: "Menunggu OTP dari Telegram...",
      otpCode: "",
      twoFactorPassword: session.twoFactorPassword || "",
      telegramIdMasked: telegramIdMeta.telegramIdMasked,
      telegramIdDigits: telegramIdMeta.telegramIdDigits
    };

  } catch (error) {
    console.error("[NOKTEL] Error polling Telegram:", error.message);
    // If auth key unreg or similar, mark account as inactive
    if (error.message.includes("AUTH_KEY_UNREGISTERED")) {
      await updateDb((nextDb) => {
        const acc = nextDb.telegramAccounts.find(x => x.id === account.id);
        if (acc) {
          acc.isActive = false;
          acc.status = "inactive";
        }
      });
    }
    
    return {
      orderId,
      number: session.number,
      numberMasked,
      phoneNumberMasked: numberMasked,
      status: "waiting",
      sms: "Gagal terhubung ke Telegram. Mencoba lagi...",
      otpCode: "",
      twoFactorPassword: session.twoFactorPassword || "",
      telegramIdMasked: telegramIdMeta.telegramIdMasked,
      telegramIdDigits: telegramIdMeta.telegramIdDigits
    };
  }
}

export async function setNoktelOrderStatus(orderId, status) {
  const result = await updateDb((nextDb) => {
    const session = nextDb.telegramOtpSessions?.find(s => s.orderId === orderId);
    if (!session) return { success: false, message: "Order tidak ditemukan." };

    if (status === "cancel" && session.status === "waiting") {
      session.status = "canceled";
      session.canceledAt = new Date().toISOString();
      return { success: true, message: "Order berhasil dibatalkan." };
    }

    if (status === "done" && session.status === "received") {
      session.status = "completed";
      session.completedAt = new Date().toISOString();
      return { success: true, message: "Order berhasil diselesaikan." };
    }

    return { success: false, message: "Status tidak dapat diubah." };
  });

  return result;
}
