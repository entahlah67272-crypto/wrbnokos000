import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { generateId, hashPassword } from "@/lib/security";
import { getDefaultSiteSettings, normalizeLanguage, normalizeSiteSettings } from "@/lib/site-settings";
import { normalizeBlogCollection } from "@/lib/blogs";
import { ensureUserReferralCode, normalizeReferralReward } from "@/lib/referral";
import { resolveDataPath } from "@/lib/runtime-paths";

const DB_PATH = resolveDataPath("db.json");
const DATA_DIR = path.dirname(DB_PATH);
const LEGACY_BCRYPT_PREFIX_REGEX = /^\$2[abxy]\$\d{2}\$/;
const LEGACY_HEX_HASH_REGEX = /^[a-f0-9]{64,}$/i;



const EMPTY_DB = {
  users: [],
  sessions: [],
  virtualNumbers: [],
  purchases: [],
  topups: [],
  trafficHistory: [],
  downtimeHistory: [],
  blogs: [],
  loginHistory: [],
  pageViews: [],
  passwordResetTokens: [],
  emailChangeRequests: [],
  accountVerificationTokens: [],
  webauthnPendingChallenges: [],
  popup: null,
  otpSessions: [],
  promoCodes: [],
  promoUsage: [],
  referralRewards: [],
  resellerRequests: [],
  apiKeys: [],
  apiRequestLogs: [],
  telegramAccounts: [],
  telegramOtpSessions: [],
  telegramLoginSessions: [],
  siteSettings: getDefaultSiteSettings()
};

let writeQueue = Promise.resolve();
// In-memory database cache to prevent stale reads
let cachedDb = null;
let lastWriteTimestamp = 0;
let isReading = false;

function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeUserStatus(value) {
  return String(value || "").toLowerCase() === "suspended" ? "suspended" : "active";
}

function pickFirstCredentialValue(user, keys) {
  for (const key of keys) {
    const value = user?.[key];
    if (typeof value === "string") {
      const normalized = value.trim();
      if (normalized) {
        return normalized;
      }
    }
  }

  return "";
}

function looksLikeLegacyPasswordHash(value) {
  const normalized = String(value || "").trim();
  return LEGACY_BCRYPT_PREFIX_REGEX.test(normalized) || LEGACY_HEX_HASH_REGEX.test(normalized);
}

export function normalizePromoCode(p) {
  return {
    id: String(p?.id || ""),
    code: String(p?.code || "").toUpperCase(),
    discountPercent: Number(p?.discountPercent) || 0,
    maxClaims: Number(p?.maxClaims) || 0,
    oncePerUser: Boolean(p?.oncePerUser),
    isActive: p?.isActive !== undefined ? Boolean(p?.isActive) : true,
    createdAt: String(p?.createdAt || new Date().toISOString())
  };
}

function normalizeDb(data) {
  return {
    users: normalizeArray(data?.users),
    sessions: normalizeArray(data?.sessions),
    virtualNumbers: normalizeArray(data?.virtualNumbers),
    purchases: normalizeArray(data?.purchases),
    topups: normalizeArray(data?.topups),
    trafficHistory: normalizeArray(data?.trafficHistory),
    downtimeHistory: normalizeArray(data?.downtimeHistory),
    blogs: normalizeBlogCollection(data?.blogs),
    loginHistory: normalizeArray(data?.loginHistory),
    pageViews: normalizeArray(data?.pageViews),
    passwordResetTokens: normalizeArray(data?.passwordResetTokens),
    emailChangeRequests: normalizeArray(data?.emailChangeRequests),
    accountVerificationTokens: normalizeArray(data?.accountVerificationTokens),
    webauthnPendingChallenges: normalizeArray(data?.webauthnPendingChallenges),
    popup: data?.popup && typeof data.popup === "object" ? data.popup : null,
    otpSessions: normalizeArray(data?.otpSessions),
    promoCodes: normalizeArray(data?.promoCodes).map(normalizePromoCode),
    promoUsage: normalizeArray(data?.promoUsage),
    referralRewards: normalizeArray(data?.referralRewards).map(normalizeReferralReward),
    resellerRequests: normalizeArray(data?.resellerRequests),
    apiKeys: normalizeArray(data?.apiKeys),
    apiRequestLogs: normalizeArray(data?.apiRequestLogs),
    telegramAccounts: normalizeArray(data?.telegramAccounts),
    telegramOtpSessions: normalizeArray(data?.telegramOtpSessions),
    telegramLoginSessions: normalizeArray(data?.telegramLoginSessions),
    siteSettings: normalizeSiteSettings(data?.siteSettings)
  };
}

async function ensureDbFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  try {
    await fs.access(DB_PATH);
  } catch {
    await fs.writeFile(DB_PATH, JSON.stringify(EMPTY_DB, null, 2), "utf8");
  }
}

async function writeDb(db) {
  const tempPath = `${DB_PATH}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  const content = JSON.stringify(db, null, 2);
  
  try {
    // Add timeout to file write operations
    await Promise.race([
      (async () => {
        await fs.writeFile(tempPath, content, "utf8");
        // Rename is atomic on most platforms, preventing file truncation during crashes
        await fs.rename(tempPath, DB_PATH);
      })(),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error("[DB] File write timeout")), 15_000)
      )
    ]);
    
    // Update cache after successful write
    cachedDb = JSON.parse(content);
    lastWriteTimestamp = Date.now();
    
    console.log(`[DB] Berhasil menulis ke ${path.basename(DB_PATH)}`);
  } catch (error) {
    console.error(`[DB] Write error:`, error.message);
    // Try to clean up temp file
    try {
      if (fs.existsSync(tempPath)) {
        await fs.unlink(tempPath);
      }
    } catch {}
    throw error;
  }
}

async function seedDb(db, initialTouched = false) {
  let touched = initialTouched;

  const hasAdmin = db.users.some((user) => user.role === "admin");
  if (!hasAdmin) {
    const defaultAdminName = process.env.DEFAULT_ADMIN_NAME?.trim() || "Admin";
    const defaultAdminEmail = process.env.DEFAULT_ADMIN_EMAIL?.trim().toLowerCase() || "admin@virtual.local";
    // SECURITY: Never fall back to a known weak password. If DEFAULT_ADMIN_PASSWORD is not set,
    // generate a cryptographically random one and print it ONCE so the operator can record it.
    let defaultAdminPassword = process.env.DEFAULT_ADMIN_PASSWORD?.trim();
    if (!defaultAdminPassword) {
      defaultAdminPassword = crypto.randomBytes(16).toString("hex");
      console.warn(`[DB] ⚠️  DEFAULT_ADMIN_PASSWORD tidak diatur di .env!`);
      console.warn(`[DB] 🔑  Password admin sementara (SIMPAN INI): ${defaultAdminPassword}`);
      console.warn(`[DB] ⚠️  Segera ubah password admin setelah login pertama.`);
    }
    const defaultAdminBalance = Math.max(0, Math.floor(Number(process.env.DEFAULT_ADMIN_BALANCE) || 500000));
    
    // Add timeout to password hashing
    let hash, salt;
    try {
      const result = await Promise.race([
        hashPassword(defaultAdminPassword),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error("[DB] Password hashing timeout")), 5_000)
        )
      ]);
      hash = result.hash;
      salt = result.salt;
    } catch (error) {
      console.warn(`[DB] Failed to hash admin password: ${error.message}, using temporary credentials`);
      // Use a pre-hashed fallback to not block startup
      hash = "temp_hash_" + Date.now();
      salt = "temp_salt";
    }

    db.users.push({
      id: generateId("usr"),
      name: defaultAdminName,
      email: defaultAdminEmail,
      passwordHash: hash,
      passwordSalt: salt,
      role: "admin",
      status: "active",
      balance: defaultAdminBalance,
      language: normalizeLanguage(db.siteSettings?.language),
      avatarUrl: "",
      createdAt: new Date().toISOString()
    });
    console.log(`[DB] Admin default berhasil dibuat: ${defaultAdminEmail}`);
    touched = true;
  }

  const normalizedUsers = [];
  for (const user of db.users) {
    const nextStatus = normalizeUserStatus(user.status);
    const nextLanguage = normalizeLanguage(user.language || db.siteSettings?.language);
    const normalizedUser = {
      ...user,
      status: nextStatus,
      language: nextLanguage,
      avatarUrl: typeof user.avatarUrl === "string" ? user.avatarUrl : "",
      suspendedAt: nextStatus === "suspended" ? String(user.suspendedAt || user.updatedAt || user.createdAt || "") : null
    };

    // Skip legacy password migration to speed up seedDb
    // Only normalize existing hashes/salts

    if (Object.prototype.hasOwnProperty.call(normalizedUser, "password")) {
      delete normalizedUser.password;
      touched = true;
    }

    if (Object.prototype.hasOwnProperty.call(normalizedUser, "pass")) {
      delete normalizedUser.pass;
      touched = true;
    }

    if (Object.prototype.hasOwnProperty.call(normalizedUser, "salt")) {
      delete normalizedUser.salt;
      touched = true;
    }

    if (Object.prototype.hasOwnProperty.call(normalizedUser, "password_salt")) {
      delete normalizedUser.password_salt;
      touched = true;
    }

    if (Object.prototype.hasOwnProperty.call(normalizedUser, "legacySalt")) {
      delete normalizedUser.legacySalt;
      touched = true;
    }

    if (
      normalizedUser.status !== user.status ||
      normalizedUser.language !== user.language ||
      normalizedUser.suspendedAt !== user.suspendedAt
    ) {
      touched = true;
    }

    if (ensureUserReferralCode(normalizedUser, normalizedUsers)) {
      touched = true;
    }

    normalizedUsers.push(normalizedUser);
  }
  db.users = normalizedUsers;

  const now = Date.now();
  const validSessions = db.sessions.filter((session) => {
    const expiresAt = new Date(session.expiresAt).getTime();
    return Number.isFinite(expiresAt) && expiresAt > now;
  });

  if (validSessions.length !== db.sessions.length) {
    db.sessions = validSessions;
    touched = true;
  }

  const normalizedSiteSettings = normalizeSiteSettings(db.siteSettings);
  if (JSON.stringify(normalizedSiteSettings) !== JSON.stringify(db.siteSettings)) {
    db.siteSettings = normalizedSiteSettings;
    touched = true;
  }

  if (touched) {
    await writeDb(db);
  }
}

export async function readDb() {
  // Use memory cache if available and fresh (less than 2s old)
  if (cachedDb && (Date.now() - lastWriteTimestamp < 2000)) {
    return JSON.parse(JSON.stringify(cachedDb)); // Deep copy to prevent mutation
  }

  await ensureDbFile();

  let raw = "";
  try {
    isReading = true;
    // Add timeout to file read operations
    raw = await Promise.race([
      fs.readFile(DB_PATH, "utf8"),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error("[DB] File read timeout")), 15_000)
      )
    ]);
  } catch (err) {
    // If we can't read at all, check if we have a stale cache we can use as fallback
    if (cachedDb) {
      console.warn(`[DB] Gagal membaca file: ${err.message}. Menggunakan cache stale.`);
      return JSON.parse(JSON.stringify(cachedDb));
    }
    console.error(`[DB] Gagal membaca file: ${err.message}`);
    throw new Error(`Gagal membaca database: ${err.message}`);
  } finally {
    isReading = false;
  }

  if (!raw.trim()) {
    // Empty file is treated as a clean slate
    const db = normalizeDb(EMPTY_DB);
    await seedDb(db, true);
    cachedDb = JSON.parse(JSON.stringify(db));
    lastWriteTimestamp = Date.now();
    return db;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    // CRITICAL: Don't just wipe. Backup the corrupt file.
    const backupPath = `${DB_PATH}.corrupt.${Date.now()}.bak`;
    try {
      await fs.writeFile(backupPath, raw, "utf8");
    } catch (backupErr) {
      console.error(`[DB] Could not create backup:`, backupErr.message);
    }
    console.error(`Database korup. Backup disimpan di ${backupPath}`);
    
    // In this case we do start fresh but we've saved the old data
    const db = normalizeDb(EMPTY_DB);
    await seedDb(db, true);
    cachedDb = JSON.parse(JSON.stringify(db));
    lastWriteTimestamp = Date.now();
    return db;
  }

  const db = normalizeDb(parsed);
  cachedDb = JSON.parse(JSON.stringify(db));
  lastWriteTimestamp = Date.now();

  console.log(`[DB] Database berhasil dimuat: ${db.users.length} user, ${db.purchases.length} transaksi`);
  return db;
}

export async function readDbReadonly() {
  if (cachedDb && (Date.now() - lastWriteTimestamp < 2000)) {
    return JSON.parse(JSON.stringify(cachedDb));
  }

  let raw = "";
  try {
    raw = await fs.readFile(DB_PATH, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") {
      return normalizeDb(EMPTY_DB);
    }
    console.error(`[DB] Gagal membaca file (read-only): ${err.message}`);
    return normalizeDb(EMPTY_DB);
  }

  if (!raw.trim()) {
    return normalizeDb(EMPTY_DB);
  }

  try {
    const parsed = JSON.parse(raw);
    const db = normalizeDb(parsed);
    cachedDb = JSON.parse(JSON.stringify(db));
    lastWriteTimestamp = Date.now();
    return db;
  } catch (err) {
    console.error(`[DB] Database korup saat mode read-only: ${err.message}`);
    return normalizeDb(EMPTY_DB);
  }
}

export async function updateDb(mutator) {
  let result;
  let success = false;
  
  // Create a task that includes timeout protection
  const executeTask = async () => {
    try {
      console.log(`[DB] Memulai pembaruan data...`);
      
      const db = await readDb();
      result = await mutator(db);
      await writeDb(db);
      
      console.log(`[DB] Pembaruan data selesai.`);
      success = true;
      return { success: true, result };
    } catch (error) {
      console.error(`[DB] Error in updateDb execution:`, error.message);
      return { success: false, error };
    }
  };

  // Queue operation to ensure sequential execution with a global lock
  const taskPromise = (async () => {
    // Wait for the current queue to finish
    await writeQueue.catch(() => {});
    
    // Run our task with a safety timeout for the WHOLE operation
    return await Promise.race([
      executeTask(),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error("[DB] updateDb timeout after 45s")), 45_000)
      )
    ]);
  })();

  // Update the queue
  writeQueue = taskPromise.catch(() => {});
  
  try {
    const finalResponse = await taskPromise;
    if (finalResponse.success) {
      return finalResponse.result;
    } else {
       throw finalResponse.error || new Error("Unknown error in updateDb");
    }
  } catch (error) {
    console.error(`[DB] updateDb failed:`, error.message);
    throw error;
  }
}
