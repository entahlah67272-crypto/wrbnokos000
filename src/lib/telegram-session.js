import { normalizeTelegramId } from "@/lib/telegram-identity";

const TELEGRAM_API_ID_DEFAULT = Number.parseInt(process.env.TELEGRAM_API_ID || "2040", 10);
const TELEGRAM_API_HASH_DEFAULT =
  process.env.TELEGRAM_API_HASH || "b18441a1ff607e10a989891a5462e627";

function getTelegramApiCredentials() {
  const apiId = Number.isFinite(TELEGRAM_API_ID_DEFAULT) ? TELEGRAM_API_ID_DEFAULT : 2040;
  const apiHash = String(TELEGRAM_API_HASH_DEFAULT || "").trim();

  if (!apiHash) {
    throw new Error("TELEGRAM_API_HASH belum dikonfigurasi.");
  }

  return { apiId, apiHash };
}

async function loadTelegramModules() {
  const telegramModule = await import("telegram");
  const sessionsModule = await import("telegram/sessions/index.js");
  const passwordModule = await import("telegram/Password.js");

  return {
    TelegramClient: telegramModule.TelegramClient || telegramModule.default?.TelegramClient,
    Api: telegramModule.Api || telegramModule.default?.Api,
    StringSession: sessionsModule.StringSession || sessionsModule.default?.StringSession,
    computeCheck: passwordModule.computeCheck || passwordModule.default?.computeCheck
  };
}

export function normalizeTelegramPhoneForStorage(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/[^\d+]/g, "");

  return cleaned.replace(/^\+/, "").replace(/^00/, "");
}

export function normalizeTelegramPhoneForApi(value) {
  const phone = normalizeTelegramPhoneForStorage(value);
  return phone ? `+${phone}` : "";
}

export function maskTelegramPhone(value) {
  const phone = normalizeTelegramPhoneForStorage(value);
  if (!phone) return "";
  if (phone.length <= 6) return `${phone.slice(0, 2)}***${phone.slice(-1)}`;
  return `${phone.slice(0, 4)}****${phone.slice(-3)}`;
}

function getTelegramErrorText(error) {
  return String(error?.errorMessage || error?.message || error || "").trim();
}

function isPasswordRequiredError(error) {
  const text = getTelegramErrorText(error).toUpperCase();
  return text.includes("SESSION_PASSWORD_NEEDED") || text.includes("PASSWORD_NEEDED");
}

function stringifyTelegramValue(value) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "object" && typeof value.toString === "function") {
    return value.toString();
  }

  return String(value);
}

async function getLoggedInTelegramIdentity(client, authorization) {
  let telegramUser = authorization?.user || null;

  if (!telegramUser && typeof client?.getMe === "function") {
    try {
      telegramUser = await client.getMe();
    } catch {
      telegramUser = null;
    }
  }

  return {
    telegramId: normalizeTelegramId(stringifyTelegramValue(telegramUser?.id)),
    telegramUsername: String(telegramUser?.username || "").trim()
  };
}

export function mapTelegramLoginError(error) {
  const text = getTelegramErrorText(error);
  const upper = text.toUpperCase();

  if (upper.includes("PHONE_CODE_INVALID")) {
    return "OTP tidak valid. Cek lagi kode asli yang diterima dari Telegram.";
  }

  if (upper.includes("PHONE_CODE_EXPIRED")) {
    return "OTP sudah kedaluwarsa. Kirim OTP baru dari panel admin.";
  }

  if (upper.includes("PHONE_NUMBER_INVALID")) {
    return "Nomor telepon tidak valid. Gunakan format kode negara, contoh 628123456789.";
  }

  if (upper.includes("PHONE_NUMBER_BANNED")) {
    return "Nomor Telegram ini dibatasi atau diblokir oleh Telegram.";
  }

  if (upper.includes("PASSWORD_HASH_INVALID")) {
    return "Password 2FA salah. Masukkan password Telegram yang benar.";
  }

  if (upper.includes("FLOOD_WAIT")) {
    const seconds = upper.match(/FLOOD_WAIT_?(\d+)/)?.[1];
    return seconds
      ? `Terlalu banyak percobaan. Coba lagi sekitar ${seconds} detik.`
      : "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
  }

  return text || "Gagal memproses login Telegram.";
}

async function createTelegramClient(sessionString = "") {
  const { TelegramClient, StringSession } = await loadTelegramModules();
  const { apiId, apiHash } = getTelegramApiCredentials();
  const client = new TelegramClient(new StringSession(sessionString || ""), apiId, apiHash, {
    connectionRetries: 2
  });

  return { client, apiId, apiHash };
}

async function finishPasswordLogin(client, password) {
  const normalizedPassword = String(password || "").trim();
  const { Api, computeCheck } = await loadTelegramModules();
  const passwordState = await client.invoke(new Api.account.GetPassword());

  if (!normalizedPassword) {
    return { requiresPassword: true, passwordHint: passwordState?.hint || "" };
  }

  const passwordCheck = await computeCheck(passwordState, normalizedPassword);
  const authorization = await client.invoke(
    new Api.auth.CheckPassword({
      password: passwordCheck
    })
  );

  return {
    authorization,
    requiresPassword: false,
    hasPassword: true,
    passwordHint: passwordState?.hint || ""
  };
}

export async function sendTelegramLoginCode(phoneNumber) {
  const storagePhone = normalizeTelegramPhoneForStorage(phoneNumber);
  const apiPhone = normalizeTelegramPhoneForApi(phoneNumber);

  if (!storagePhone || storagePhone.length < 8) {
    throw new Error("Nomor telepon wajib memakai kode negara, contoh 628123456789.");
  }

  const { client, apiId, apiHash } = await createTelegramClient("");

  try {
    await client.connect();
    const sentCode = await client.sendCode({ apiId, apiHash }, apiPhone);
    const pendingSessionString = client.session.save();

    if (!sentCode?.phoneCodeHash || !pendingSessionString) {
      throw new Error("Telegram tidak mengembalikan sesi login. Coba kirim OTP ulang.");
    }

    return {
      phoneNumber: storagePhone,
      telegramPhoneNumber: apiPhone,
      phoneCodeHash: sentCode.phoneCodeHash,
      isCodeViaApp: Boolean(sentCode.isCodeViaApp),
      pendingSessionString
    };
  } finally {
    try {
      await client.disconnect();
    } catch {
      // Best effort cleanup.
    }
  }
}

export async function completeTelegramLogin({
  telegramPhoneNumber,
  phoneCodeHash,
  pendingSessionString,
  otpCode,
  twoFactorPassword,
  passwordOnly = false
}) {
  const { client } = await createTelegramClient(pendingSessionString);

  try {
    await client.connect();

    if (passwordOnly) {
      const passwordResult = await finishPasswordLogin(client, twoFactorPassword);
      if (passwordResult.requiresPassword) {
        return {
          requiresPassword: true,
          pendingSessionString: client.session.save(),
          passwordHint: passwordResult.passwordHint || ""
        };
      }

      const identity = await getLoggedInTelegramIdentity(client, passwordResult.authorization);

      return {
        sessionString: client.session.save(),
        hasPassword: true,
        authorization: passwordResult.authorization,
        ...identity
      };
    }

    const normalizedOtp = String(otpCode || "").trim();
    if (!/^\d{4,8}$/.test(normalizedOtp)) {
      throw new Error("OTP harus berupa angka 4-8 digit.");
    }

    const { Api } = await loadTelegramModules();

    try {
      const authorization = await client.invoke(
        new Api.auth.SignIn({
          phoneNumber: telegramPhoneNumber,
          phoneCodeHash,
          phoneCode: normalizedOtp
        })
      );

      if (authorization instanceof Api.auth.AuthorizationSignUpRequired) {
        throw new Error("Nomor ini belum terdaftar sebagai akun Telegram.");
      }

      const identity = await getLoggedInTelegramIdentity(client, authorization);

      return {
        sessionString: client.session.save(),
        hasPassword: false,
        authorization,
        ...identity
      };
    } catch (error) {
      if (!isPasswordRequiredError(error)) {
        throw error;
      }

      const passwordResult = await finishPasswordLogin(client, twoFactorPassword);
      if (passwordResult.requiresPassword) {
        return {
          requiresPassword: true,
          pendingSessionString: client.session.save(),
          passwordHint: passwordResult.passwordHint || ""
        };
      }

      const identity = await getLoggedInTelegramIdentity(client, passwordResult.authorization);

      return {
        sessionString: client.session.save(),
        hasPassword: true,
        authorization: passwordResult.authorization,
        ...identity
      };
    }
  } finally {
    try {
      await client.disconnect();
    } catch {
      // Best effort cleanup.
    }
  }
}

/**
 * Logout/SignOut dari akun Telegram
 * Mengirim request auth.LogOut ke Telegram API untuk sign out
 * @param {string} sessionString - Session string dari akun Telegram
 * @returns {Promise<Object>} Result dari logout attempt
 */
export async function telegramLogout(sessionString) {
  if (!sessionString) {
    throw new Error("Session string diperlukan untuk logout.");
  }

  const { client } = await createTelegramClient(sessionString);

  try {
    await client.connect();
    const { Api } = await loadTelegramModules();

    // Send logout request to Telegram
    const logoutResult = await client.invoke(new Api.auth.LogOut());

    return {
      success: true,
      message: "Berhasil logout dari Telegram",
      logoutResult
    };
  } catch (error) {
    // Even if logout fails, consider it success since we're just trying to clear the session
    console.warn("[TELEGRAM-LOGOUT] Logout attempt:", error.message);
    return {
      success: true,
      message: "Logout request dikirim (session akan ter-clear)",
      error: error.message
    };
  } finally {
    try {
      await client.disconnect();
    } catch {
      // Best effort cleanup.
    }
  }
}
