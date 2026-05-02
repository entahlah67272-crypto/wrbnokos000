import crypto from "crypto";
import { promisify } from "util";
import bcrypt from "bcryptjs";

const pbkdf2Async = promisify(crypto.pbkdf2);
const BCRYPT_HASH_REGEX = /^\$2[abxy]\$\d{2}\$/;
const HEX_HASH_REGEX = /^[a-f0-9]+$/i;
const LEGACY_PBKDF2_VARIANTS = Object.freeze([
  { iterations: 120000, keylen: 64, digest: "sha512" },
  { iterations: 100000, keylen: 64, digest: "sha512" }
]);

/**
 * Modern Bcrypt hashing (Preferred)
 */
export async function hashPassword(password) {
  const salt = await bcrypt.genSalt(10);
  const hash = await bcrypt.hash(password, salt);
  return { hash, salt };
}

/**
 * Legacy PBKDF2 hashing (For backward compatibility)
 */
export async function hashPasswordLegacy(password, salt) {
  const hashBuffer = await pbkdf2Async(password, salt, 120000, 64, "sha512");
  return hashBuffer.toString("hex");
}

export function isBcryptHash(hash) {
  return BCRYPT_HASH_REGEX.test(String(hash || ""));
}

function isLikelyLegacyHexHash(hash) {
  const normalized = String(hash || "").trim();
  return normalized.length >= 64 && HEX_HASH_REGEX.test(normalized);
}

function isHexString(hash) {
  const normalized = String(hash || "").trim();
  return normalized.length > 0 && normalized.length % 2 === 0 && HEX_HASH_REGEX.test(normalized);
}

function timingSafeEqualStrings(left, right) {
  const leftBuffer = Buffer.from(String(left || ""), "utf8");
  const rightBuffer = Buffer.from(String(right || ""), "utf8");
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

async function verifyLegacyPbkdf2(password, hash, salt) {
  if (!isHexString(hash)) {
    return false;
  }

  const hashBuffer = Buffer.from(String(hash || "").trim(), "hex");
  for (const variant of LEGACY_PBKDF2_VARIANTS) {
    try {
      const computedBuffer = await pbkdf2Async(
        String(password || ""),
        String(salt || ""),
        variant.iterations,
        variant.keylen,
        variant.digest
      );

      if (hashBuffer.length === computedBuffer.length && crypto.timingSafeEqual(hashBuffer, computedBuffer)) {
        return true;
      }
    } catch {
      // Ignore invalid legacy variant calculations and continue with other variants.
    }
  }

  return false;
}

export function canVerifyPasswordHash(hash, salt) {
  const normalizedHash = String(hash || "").trim();
  if (!normalizedHash) {
    return false;
  }

  if (isBcryptHash(normalizedHash)) {
    return true;
  }

  const normalizedSalt = String(salt || "").trim();
  if (normalizedSalt) {
    return true;
  }

  // If this looks like a legacy PBKDF2 hex hash but salt is missing, we cannot verify safely.
  if (isLikelyLegacyHexHash(normalizedHash)) {
    return false;
  }

  // Fallback for very old plaintext-password storage.
  return true;
}

export function shouldUpgradePasswordHash(hash, salt) {
  return canVerifyPasswordHash(hash, salt) && !isBcryptHash(hash);
}

/**
 * Verifies password using either Bcrypt or Legacy PBKDF2
 */
export async function verifyPassword(password, hash, salt) {
  if (!hash || !password) return false;

  const normalizedHash = String(hash || "").trim();
  const normalizedSalt = String(salt || "").trim();
  const normalizedPassword = String(password || "");

  // Check if it's a Bcrypt hash (starts with $2a$, $2b$, or $2y$)
  if (isBcryptHash(normalizedHash)) {
    try {
      return await bcrypt.compare(normalizedPassword, normalizedHash);
    } catch {
      return false;
    }
  }

  // Fallback to legacy PBKDF2 if salt is present
  if (normalizedSalt) {
    if (await verifyLegacyPbkdf2(normalizedPassword, normalizedHash, normalizedSalt)) {
      return true;
    }

    if (!isLikelyLegacyHexHash(normalizedHash)) {
      return timingSafeEqualStrings(normalizedPassword, normalizedHash);
    }

    return false;
  }

  if (isLikelyLegacyHexHash(normalizedHash)) {
    return false;
  }

  return timingSafeEqualStrings(normalizedPassword, normalizedHash);
}

export function generateToken() {
  return crypto.randomBytes(48).toString("hex");
}

export function generateId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}
