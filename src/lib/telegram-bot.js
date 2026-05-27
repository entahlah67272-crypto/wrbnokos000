import TelegramBot from "node-telegram-bot-api";
import { readDbReadonly, updateDb } from "@/lib/db";
import { normalizePurchaseRecord } from "@/lib/purchase-status";
import { formatRequestMetadataText } from "@/lib/request-metadata";
import { getConfiguredSiteUrl } from "@/lib/site-url";

const TELEGRAM_BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
const TELEGRAM_BOT_USERNAME = String(
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || process.env.TELEGRAM_BOT_USERNAME || ""
)
  .trim()
  .replace(/^@+/, "");
const TELEGRAM_SITE_URL = getConfiguredSiteUrl();
const BOT_STATE_KEY = Symbol.for("aryanokos.telegram.bot.state");
const MAIN_MENU_BUTTONS = {
  menu: "🏠 Menu",
  saldo: "💳 Saldo",
  orders: "📦 Order Saya",
  topups: "💰 Topup Saya",
  profile: "👤 Profil Saya",
  help: "❓ Bantuan",
  linkStatus: "🔗 Cek Tautan"
};

MAIN_MENU_BUTTONS.notificationTargets = "📣 Target Notif";

const TELEGRAM_NOTIFICATION_CHAT_TYPES = new Set(["channel", "supergroup", "group"]);
const TELEGRAM_LINK_HOSTNAMES = new Set(["t.me", "telegram.me", "www.t.me", "www.telegram.me"]);

function getBotState() {
  if (!globalThis[BOT_STATE_KEY]) {
    globalThis[BOT_STATE_KEY] = {
      bot: null,
      handlersBound: false,
      pollingStarted: false,
      startPromise: null
    };
  }

  return globalThis[BOT_STATE_KEY];
}

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function maskNumber(number) {
  if (!number) return "Unknown";
  const str = String(number).trim();
  if (str.length <= 6) return str[0] + "***" + str.slice(-1);
  return str.slice(0, 5) + "****" + str.slice(-2);
}

function maskUsername(name) {
  const str = String(name || "").trim();
  if (!str) return "User***";
  if (str.length <= 2) return str + "***";
  if (str.length <= 4) return str.slice(0, 2) + "**";
  return str.slice(0, 3) + "***" + str.slice(-1);
}

function maskOtp(otp) {
  if (!otp) return "";
  const str = String(otp).trim();
  if (!str) return "";
  if (str.length <= 2) return str[0] + "*";
  return str[0] + "*".repeat(str.length - 2) + str.slice(-1);
}

function maskChatId(chatId) {
  const normalized = String(chatId || "").trim();
  if (!normalized) return "unknown";
  if (normalized.length <= 5) return normalized;
  return `${normalized.slice(0, 2)}xxx${normalized.slice(-2)}`;
}

function truncateText(text, maxLength = 120) {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 3)}...`;
}

function normalizeTelegramContext(context) {
  const normalized = String(context || "").trim();
  return normalized || "general";
}

function shouldRetryWithoutMarkdown(error) {
  const description =
    error?.response?.body?.description || error?.responseData?.description || error?.message || String(error || "");
  const message = String(description).toLowerCase();
  return (
    message.includes("parse entities") ||
    message.includes("can't parse") ||
    message.includes("can`t parse") ||
    message.includes("entity") ||
    message.includes("markdown")
  );
}

function formatCurrency(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function formatDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    return "-";
  }

  return date.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function formatMaskedOtp(value) {
  return maskOtp(value) || "-";
}

function formatMaskedSms(value) {
  return value ? "Tersedia, disensor demi keamanan." : "-";
}

function isAdminUser(user) {
  return String(user?.role || "").trim().toLowerCase() === "admin";
}

function normalizeTelegramRecipient(value) {
  const normalized = String(value || "").trim();
  if (!normalized) {
    return "";
  }

  if (/^-?\d+$/.test(normalized)) {
    return normalized;
  }

  const username = normalized.replace(/^@+/, "");
  if (/^[a-zA-Z0-9_]{5,}$/.test(username)) {
    return `@${username}`;
  }

  return normalized;
}

function normalizeTelegramRecipientList(value) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(list.map((item) => normalizeTelegramRecipient(item)).filter(Boolean))];
}

function parseTelegramTargetInput(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return {
      ok: false,
      error: "Masukkan ID chat negatif, @username channel, atau link Telegram."
    };
  }

  if (/^-?\d+$/.test(raw)) {
    return { ok: true, target: raw, source: "chat_id" };
  }

  const username = raw.replace(/^@+/, "");
  if (/^[a-zA-Z0-9_]{5,}$/.test(username)) {
    return { ok: true, target: `@${username}`, source: raw.startsWith("@") ? "username" : "username_text" };
  }

  const maybeUrl = /^[a-z]+:\/\//i.test(raw) ? raw : /^[a-zA-Z0-9.+_-]+\.[a-zA-Z]{2,}\//.test(raw) ? `https://${raw}` : raw;
  if (/^https?:\/\//i.test(maybeUrl) || /^tg:\/\//i.test(maybeUrl)) {
    try {
      const url = new URL(maybeUrl);
      const hostname = String(url.hostname || "").toLowerCase();

      if (url.protocol === "tg:") {
        const domain = url.searchParams.get("domain");
        if (domain && /^[a-zA-Z0-9_]{5,}$/.test(domain)) {
          return { ok: true, target: `@${domain}`, source: "tg_resolve_link" };
        }
      }

      if (!TELEGRAM_LINK_HOSTNAMES.has(hostname)) {
        return {
          ok: false,
          error: "Link Telegram tidak dikenali. Gunakan link t.me, username, atau chat ID."
        };
      }

      const segments = url.pathname.split("/").filter(Boolean);
      if (segments.length === 0) {
        return {
          ok: false,
          error: "Link Telegram belum berisi username atau ID channel."
        };
      }

      const [first, second] = segments;
      if (first === "c" && /^\d+$/.test(second || "")) {
        return {
          ok: true,
          target: `-100${second}`,
          source: "internal_channel_link"
        };
      }

      if (first === "joinchat" || first.startsWith("+")) {
        return {
          ok: false,
          error: "Link invite privat tidak bisa diubah otomatis ke chat ID. Pakai @username publik atau chat ID numerik."
        };
      }

      const publicName = String(first || "").replace(/^@+/, "");
      if (/^[a-zA-Z0-9_]{5,}$/.test(publicName)) {
        return {
          ok: true,
          target: `@${publicName}`,
          source: "public_link"
        };
      }
    } catch {
      return {
        ok: false,
        error: "Format link Telegram tidak valid."
      };
    }
  }

  return {
    ok: false,
    error: "Format target belum didukung. Gunakan ID negatif, @username, atau link Telegram."
  };
}

function formatTelegramChatType(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "channel") return "Channel";
  if (normalized === "supergroup") return "Supergroup";
  if (normalized === "group") return "Group";
  return normalized || "-";
}

function getTelegramChatLabel(chat) {
  if (!chat || typeof chat !== "object") {
    return "";
  }

  const title = String(chat.title || "").trim();
  if (title) {
    return title;
  }

  const username = String(chat.username || "").trim();
  if (username) {
    return `@${username.replace(/^@+/, "")}`;
  }

  return "";
}

async function resolveTelegramTarget(bot, rawTarget) {
  const parsed = parseTelegramTargetInput(rawTarget);
  if (!parsed.ok) {
    return parsed;
  }

  const normalizedTarget = normalizeTelegramRecipient(parsed.target);
  let chat = null;
  let resolutionError = "";

  try {
    chat = await bot.getChat(normalizedTarget);
  } catch (error) {
    resolutionError = error?.message || String(error);
  }

  if (chat) {
    const chatType = String(chat?.type || "").trim().toLowerCase();
    if (!TELEGRAM_NOTIFICATION_CHAT_TYPES.has(chatType)) {
      return {
        ok: false,
        error: "Target Telegram ini valid, tapi bukan channel atau group yang bisa dipakai untuk notifikasi admin."
      };
    }

    return {
      ok: true,
      target: String(chat.id),
      input: normalizedTarget,
      resolved: true,
      chatType,
      title: getTelegramChatLabel(chat),
      username: chat?.username ? `@${String(chat.username).replace(/^@+/, "")}` : "",
      resolutionError: ""
    };
  }

  return {
    ok: true,
    target: normalizedTarget,
    input: normalizedTarget,
    resolved: false,
    chatType: "",
    title: "",
    username: "",
    resolutionError
  };
}

function getConfiguredNotificationTargets(source) {
  return normalizeTelegramRecipientList(source?.siteSettings?.telegramNotificationTargets);
}

function normalizeOrderStatusLabel(value) {
  const normalized = normalizeText(value);
  if (normalized === "received") return "OTP Masuk";
  if (normalized === "completed") return "Selesai";
  if (normalized === "canceled") return "Dibatalkan";
  if (normalized === "failed") return "Gagal";
  if (normalized === "expired") return "Expired";
  return "Menunggu";
}

function normalizeTopupStatusLabel(value) {
  const normalized = normalizeText(value);
  if (normalized === "completed") return "Berhasil";
  if (normalized === "expired") return "Expired";
  if (normalized === "canceled") return "Dibatalkan";
  if (normalized === "failed") return "Gagal";
  return "Pending";
}

function getOrderStatusEmoji(value) {
  const normalized = normalizeText(value);
  if (normalized === "received") return "📩";
  if (normalized === "completed") return "✅";
  if (normalized === "canceled") return "🚫";
  if (normalized === "failed") return "❌";
  if (normalized === "expired") return "⏳";
  return "🕐";
}

function getTopupStatusEmoji(value) {
  const normalized = normalizeText(value);
  if (normalized === "completed") return "✅";
  if (normalized === "expired") return "⏳";
  if (normalized === "canceled") return "🚫";
  if (normalized === "failed") return "❌";
  return "🕐";
}

function buildReplyKeyboard() {
  return {
    keyboard: [
      [{ text: MAIN_MENU_BUTTONS.saldo }, { text: MAIN_MENU_BUTTONS.orders }],
      [{ text: MAIN_MENU_BUTTONS.topups }, { text: MAIN_MENU_BUTTONS.profile }],
      [{ text: MAIN_MENU_BUTTONS.help }, { text: MAIN_MENU_BUTTONS.linkStatus }],
      [{ text: MAIN_MENU_BUTTONS.menu }]
    ],
    resize_keyboard: true,
    is_persistent: true
  };
}

function buildLinkedInlineKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "💳 Saldo", callback_data: "menu:saldo" },
        { text: "📦 Order", callback_data: "menu:orders" }
      ],
      [
        { text: "💰 Topup", callback_data: "menu:topups" },
        { text: "👤 Profil", callback_data: "menu:profile" }
      ],
      [
        { text: "❓ Bantuan", callback_data: "menu:help" },
        { text: "🔗 Cek Tautan", callback_data: "menu:link-status" }
      ],
      [
        { text: "🔄 Refresh", callback_data: "menu:start" },
        { text: "🌐 Buka Panel", url: `${TELEGRAM_SITE_URL}/dashboard` }
      ]
    ]
  };
}

function buildUnlinkedInlineKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "🔁 Cek Tautan Lagi", callback_data: "menu:link-status" }],
      [{ text: "🔗 Tautkan Akun", url: `${TELEGRAM_SITE_URL}/profile` }],
      [{ text: "🌐 Buka Website", url: TELEGRAM_SITE_URL }],
      [{ text: "❓ Bantuan", callback_data: "menu:help" }]
    ]
  };
}

function buildOrdersInlineKeyboard(purchases) {
  const rows = [];
  for (const purchase of purchases.slice(0, 3)) {
    rows.push([
      {
        text: `📄 Detail ${String(purchase.orderId || purchase.id || "").slice(-10) || "Order"}`,
        callback_data: `order:${String(purchase.orderId || purchase.id || "").slice(0, 50)}`
      }
    ]);
  }
  rows.push([{ text: "🏠 Menu", callback_data: "menu:start" }]);
  return { inline_keyboard: rows };
}

function buildTopupsInlineKeyboard(topups) {
  const rows = [];
  for (const topup of topups.slice(0, 3)) {
    rows.push([
      {
        text: `📄 Detail ${String(topup.orderId || topup.id || "").slice(-10) || "Topup"}`,
        callback_data: `topup:${String(topup.id || "").slice(0, 50)}`
      }
    ]);
  }
  rows.push([{ text: "🏠 Menu", callback_data: "menu:start" }]);
  return { inline_keyboard: rows };
}

function buildHelpText() {
  return [
    "🤖 Panduan Bot ARYANOKOS",
    "",
    "Perintah yang bisa dipakai:",
    "🏠 /start - buka menu utama",
    "❓ /help - lihat bantuan",
    "🔗 /status - cek status tautan Telegram",
    "💳 /saldo - cek saldo akun",
    "📦 /orders - lihat 5 order terakhir",
    "📄 /order <id> - lihat detail order",
    "💰 /topups - lihat 5 topup terakhir",
    "💵 /topup <id> - lihat detail topup",
    "👤 /me - lihat profil akun",
    "",
    "✨ Tombol menu di bawah chat juga bisa dipakai supaya lebih cepat."
  ].join("\n");
}

void [buildReplyKeyboard, buildLinkedInlineKeyboard, buildHelpText];

function buildReplyKeyboardForUser(user = null) {
  const keyboard = [
    [{ text: MAIN_MENU_BUTTONS.saldo }, { text: MAIN_MENU_BUTTONS.orders }],
    [{ text: MAIN_MENU_BUTTONS.topups }, { text: MAIN_MENU_BUTTONS.profile }],
    [{ text: MAIN_MENU_BUTTONS.help }, { text: MAIN_MENU_BUTTONS.linkStatus }]
  ];

  if (isAdminUser(user)) {
    keyboard.push([{ text: MAIN_MENU_BUTTONS.notificationTargets }]);
  }

  keyboard.push([{ text: MAIN_MENU_BUTTONS.menu }]);

  return {
    keyboard,
    resize_keyboard: true,
    is_persistent: true
  };
}

function buildMaintenanceSettingsMessage(isEnabled = false) {
  return [
    "🔧 Pengaturan Maintenance Mode",
    "",
    `⏸️ Status Saat Ini: ${isEnabled ? "🔴 AKTIF" : "🟢 NONAKTIF"}`,
    "",
    isEnabled
      ? "❌ Maintenance mode sedang AKTIF. User tidak bisa mengakses aplikasi."
      : "✅ Maintenance mode NONAKTIF. Aplikasi berjalan normal.",
    "",
    "Perintah:",
    "🟢 /settings true - AKTIFKAN maintenance mode",
    "🔴 /settings false - NONAKTIFKAN maintenance mode"
  ].join("\n");
}

function buildLinkedInlineKeyboardForUser(user = null) {
  const inlineKeyboard = [
    [
      { text: "Saldo", callback_data: "menu:saldo" },
      { text: "Order", callback_data: "menu:orders" }
    ],
    [
      { text: "Topup", callback_data: "menu:topups" },
      { text: "Profil", callback_data: "menu:profile" }
    ],
    [
      { text: "Bantuan", callback_data: "menu:help" },
      { text: "Cek Tautan", callback_data: "menu:link-status" }
    ]
  ];

  if (isAdminUser(user)) {
    inlineKeyboard.push([{ text: "Target Notif", callback_data: "menu:notify-targets" }]);
  }

  inlineKeyboard.push([
    { text: "Refresh", callback_data: "menu:start" },
    { text: "Buka Panel", url: `${TELEGRAM_SITE_URL}/dashboard` }
  ]);

  return {
    inline_keyboard: inlineKeyboard
  };
}

function buildHelpTextForUser(user = null) {
  const lines = [
    "🤖 Panduan Bot ARYANOKOS",
    "",
    "Perintah yang bisa dipakai:",
    "🏠 /start - buka menu utama",
    "❓ /help - lihat bantuan",
    "🔗 /status - cek status tautan Telegram",
    "💳 /saldo - cek saldo akun",
    "📦 /orders - lihat 5 order terakhir",
    "📄 /order <id> - lihat detail order",
    "💰 /topups - lihat 5 topup terakhir",
    "💵 /topup <id> - lihat detail topup",
    "👤 /me - lihat profil akun"
  ];

  if (isAdminUser(user)) {
    lines.push(
      "🔧 /settings - pengaturan maintenance",
      "📣 /channels - lihat daftar channel/group notifikasi",
      "➕ /addchannel <id|@username|link> - tambah target notifikasi",
      "➖ /removechannel <id|@username|link> - hapus target notifikasi",
      "🆔 /chatid <id|@username|link> - ubah link Telegram jadi target siap pakai"
    );
  }

  lines.push("", "✨ Tombol menu di bawah chat juga bisa dipakai supaya lebih cepat.");

  return lines.join("\n");
}

function buildNotificationTargetsMessage(targets, details = []) {
  const lines = [
    "📣 Target Notifikasi Admin",
    "",
    "Semua notifikasi admin akan dikirim ke chat admin yang tertaut dan target channel/group berikut."
  ];

  if (!targets.length) {
    lines.push("", "Belum ada target channel/group tambahan yang tersimpan.");
  } else {
    lines.push("", "Target aktif:");
    targets.forEach((target, index) => {
      const detail = details[index] || null;
      const detailLines = [`${index + 1}. ${detail?.label || target}`, `   Target: ${target}`];
      if (detail?.chatType) {
        detailLines.push(`   Tipe: ${formatTelegramChatType(detail.chatType)}`);
      }
      if (detail?.username && detail.username !== target) {
        detailLines.push(`   Username: ${detail.username}`);
      }
      lines.push(...detailLines);
    });
  }

  lines.push(
    "",
    "Cara tambah target:",
    "- /addchannel -1001234567890",
    "- /addchannel @namachannel",
    "- /addchannel https://t.me/namachannel",
    "- /addchannel https://t.me/c/1234567890/15",
    "",
    "Cek ID dari link:",
    "- /chatid https://t.me/namachannel",
    "",
    "Hapus target:",
    "- /removechannel -1001234567890",
    "",
    "Bot harus sudah ada di channel/group dan punya izin kirim pesan."
  );

  return lines.join("\n");
}

function buildTelegramTargetResolutionMessage(rawInput, resolution) {
  const lines = [
    "🆔 Hasil Cek Target Telegram",
    "",
    `Input: ${String(rawInput || "").trim() || "-"}`,
    `Target siap pakai: ${resolution.target}`
  ];

  if (resolution.title) {
    lines.push(`Nama: ${resolution.title}`);
  }

  if (resolution.username && resolution.username !== resolution.target) {
    lines.push(`Username: ${resolution.username}`);
  }

  if (resolution.chatType) {
    lines.push(`Tipe: ${formatTelegramChatType(resolution.chatType)}`);
  }

  if (resolution.resolved) {
    lines.push("", "✅ Target ini berhasil diverifikasi oleh bot.");
  } else {
    lines.push(
      "",
      "⚠️ Link/target berhasil diparse, tapi bot belum bisa memverifikasi langsung.",
      "Pastikan bot sudah ditambahkan ke channel/group dan punya izin kirim pesan."
    );
  }

  if (resolution.resolutionError) {
    lines.push(`Info verifikasi: ${resolution.resolutionError}`);
  }

  lines.push("", `Untuk menambahkannya, kirim: /addchannel ${resolution.target}`);

  return lines.join("\n");
}

function buildUnlinkedMessage(chatId = "") {
  const botInfo = TELEGRAM_BOT_USERNAME ? `@${TELEGRAM_BOT_USERNAME}` : "bot Telegram";
  const normalizedChatId = String(chatId || "").trim();
  return [
    `👋 Halo! Kamu sedang chat dengan ${botInfo}.`,
    "✨ Selamat datang di bot ARYANOKOS.",
    "",
    "⚠️ Telegram ini belum tertaut ke akun panel mana pun.",
    normalizedChatId ? `🆔 ID Telegram Anda: ${normalizedChatId}` : "",
    "🔗 Buka website lalu tautkan Telegram dari halaman profil supaya Anda bisa cek saldo, order, dan topup langsung dari bot ini."
  ]
    .filter(Boolean)
    .join("\n");
}

function buildWelcomeQuickActions() {
  return [
    "🎉 Senang bisa nemenin kamu di sini.",
    "Bot ini siap bantu cek info akun lebih cepat langsung dari Telegram.",
    "",
    "👇 Aksi cepat yang tersedia:",
    "- cek saldo akun",
    "- lihat order terakhir",
    "- lihat riwayat topup",
    "- lihat status tautan Telegram",
    "",
    "💡 Kalau bingung, cukup ketik /help kapan saja."
  ].join("\n");
}

function buildMenuMessage(user, purchases, topups) {
  return [
    `👋 Halo, ${user?.name || "User"}!`,
    "🎉 Selamat datang kembali di bot ARYANOKOS.",
    "Semua ringkasan akun penting bisa kamu pantau langsung dari sini.",
    "",
    "✅ Telegram Anda sudah tertaut ke akun panel ini.",
    `💳 Saldo saat ini: ${formatCurrency(user?.balance)}`,
    `📦 Total order tercatat: ${purchases.length}`,
    `💰 Total topup tercatat: ${topups.length}`,
    "",
    "✨ Pilih menu di bawah atau gunakan tombol cepat."
  ].join("\n");
}

function buildLinkStatusMessage(user) {
  if (!user) {
    return [
      "🔗 Status Tautan Telegram",
      "",
      "⚠️ Telegram ini belum tertaut ke akun panel.",
      "Silakan tautkan dulu dari halaman profil website."
    ].join("\n");
  }

  const telegramIdentifier = user?.telegramUsername
    ? `@${String(user.telegramUsername).replace(/^@+/, "")}`
    : `ID ${String(user?.telegramId || "-").trim() || "-"}`;

  return [
    "🔗 Status Tautan Telegram",
    "",
    "✅ Telegram ini sudah tertaut dengan aman.",
    `👤 Nama akun: ${user?.name || "-"}`,
    `📧 Email: ${user?.email || "-"}`,
    `🪪 Identitas Telegram: ${telegramIdentifier}`
  ].join("\n");
}

function buildProfileMessage(user, purchases, topups) {
  return [
    "👤 Profil Akun",
    "",
    `👤 Nama: ${user?.name || "-"}`,
    `📧 Email: ${user?.email || "-"}`,
    `🛡️ Status akun: ${String(user?.status || "active").toLowerCase() === "suspended" ? "Suspended" : "Active"}`,
    `💳 Saldo: ${formatCurrency(user?.balance)}`,
    `📲 Telegram: ${user?.telegramUsername ? `@${String(user.telegramUsername).replace(/^@+/, "")}` : `ID ${user?.telegramId || "-"}`}`,
    `🗓️ Member sejak: ${formatDate(user?.createdAt)}`,
    `📦 Jumlah order: ${purchases.length}`,
    `💰 Jumlah topup: ${topups.length}`
  ].join("\n");
}

function buildOrdersMessage(purchases) {
  if (!purchases.length) {
    return "📦 Belum ada riwayat order untuk akun ini.";
  }

  return [
    "📦 5 Order Terakhir",
    "",
    ...purchases.slice(0, 5).map((purchase, index) => {
      const normalized = normalizePurchaseRecord(purchase);
      return [
        `${index + 1}. ${getOrderStatusEmoji(normalized.status)} ${normalized.serviceName || normalized.serviceId || "Layanan"}`,
        `🆔 ID: ${normalized.orderId || normalized.id || "-"}`,
        `📌 Status: ${normalizeOrderStatusLabel(normalized.status)}`,
        `📱 Nomor: ${normalized.number || "-"}`,
        `🔐 OTP: ${formatMaskedOtp(normalized.otpCode)}`,
        `💵 Harga: ${formatCurrency(normalized.price)}`,
        `🕒 Waktu: ${formatDate(normalized.createdAt)}`
      ].join("\n");
    })
  ].join("\n\n");
}

function buildOrderDetailMessage(purchase) {
  if (!purchase) {
    return "🔎 Order tidak ditemukan. Pastikan ID yang Anda kirim sudah benar.";
  }

  const normalized = normalizePurchaseRecord(purchase);
  return [
    "📄 Detail Order",
    "",
    `🧩 Layanan: ${normalized.serviceName || normalized.serviceId || "-"}`,
    `🆔 Order ID: ${normalized.orderId || normalized.id || "-"}`,
    `${getOrderStatusEmoji(normalized.status)} Status: ${normalizeOrderStatusLabel(normalized.status)}`,
    `📱 Nomor: ${normalized.number || "-"}`,
    `🔐 OTP: ${formatMaskedOtp(normalized.otpCode)}`,
    `💬 SMS: ${formatMaskedSms(normalized.sms)}`,
    `🌍 Negara: ${normalized.country || "-"}`,
    `💵 Harga: ${formatCurrency(normalized.price)}`,
    `🕒 Dibuat: ${formatDate(normalized.createdAt)}`,
    `🔄 Diperbarui: ${formatDate(normalized.updatedAt)}`
  ].join("\n");
}

function buildTopupsMessage(topups) {
  if (!topups.length) {
    return "💰 Belum ada riwayat topup untuk akun ini.";
  }

  return [
    "💰 5 Topup Terakhir",
    "",
    ...topups.slice(0, 5).map((topup, index) =>
      [
        `${index + 1}. ${getTopupStatusEmoji(topup.status)} ${formatCurrency(topup.amount)}`,
        `🆔 ID: ${topup.id || "-"}`,
        `🧾 Order ID: ${topup.orderId || "-"}`,
        `📌 Status: ${normalizeTopupStatusLabel(topup.status)}`,
        `🏦 Metode: ${String(topup.paymentMethod || "-").toUpperCase()}`,
        `🕒 Dibuat: ${formatDate(topup.createdAt)}`
      ].join("\n")
    )
  ].join("\n\n");
}

function buildTopupDetailMessage(topup) {
  if (!topup) {
    return "🔎 Topup tidak ditemukan. Pastikan ID yang Anda kirim sudah benar.";
  }

  return [
    "🧾 Detail Topup",
    "",
    `🆔 Topup ID: ${topup.id || "-"}`,
    `🧾 Order ID: ${topup.orderId || "-"}`,
    `${getTopupStatusEmoji(topup.status)} Status: ${normalizeTopupStatusLabel(topup.status)}`,
    `💵 Nominal: ${formatCurrency(topup.amount)}`,
    `💸 Fee: ${formatCurrency(topup.fee)}`,
    `💳 Total bayar: ${formatCurrency(topup.totalPayment)}`,
    `🏦 Metode: ${String(topup.paymentMethod || "-").toUpperCase()}`,
    `🔢 Nomor bayar: ${topup.paymentNumber || "-"}`,
    `⏳ Expired: ${formatDate(topup.expiredAt)}`,
    `🕒 Dibuat: ${formatDate(topup.createdAt)}`,
    `✅ Selesai: ${formatDate(topup.completedAt)}`
  ].join("\n");
}

function isPrivateChat(message) {
  return String(message?.chat?.type || "private") === "private";
}

function getChatIdFromMessage(message) {
  return String(message?.chat?.id || message?.from?.id || "").trim();
}

async function resolveTelegramAccountContext(chatId) {
  const normalizedChatId = String(chatId || "").trim();
  const db = await readDbReadonly();
  const users = Array.isArray(db.users) ? db.users : [];
  const purchasesSource = Array.isArray(db.purchases) ? db.purchases : [];
  const topupsSource = Array.isArray(db.topups) ? db.topups : [];
  const user = users.find((item) => String(item?.telegramId || "").trim() === normalizedChatId) || null;
  const purchases = user
    ? purchasesSource
        .filter((item) => item && item.userId === user.id)
        .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
    : [];
  const topups = user
    ? topupsSource
        .filter((item) => item && item.userId === user.id)
        .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
    : [];

  return { db, user, purchases, topups };
}

async function describeNotificationTargets(bot, targets) {
  return Promise.all(
    targets.map(async (target) => {
      try {
        const chat = await bot.getChat(target);
        return {
          label: getTelegramChatLabel(chat) || target,
          chatType: String(chat?.type || "").trim().toLowerCase(),
          username: chat?.username ? `@${String(chat.username).replace(/^@+/, "")}` : ""
        };
      } catch (error) {
        return {
          label: target,
          chatType: "",
          username: "",
          error: error?.message || String(error)
        };
      }
    })
  );
}

async function requireAdminTelegramContext(bot, messageOrChatId, context) {
  const chatId = typeof messageOrChatId === "string" ? messageOrChatId : getChatIdFromMessage(messageOrChatId);
  const contextData = await resolveTelegramAccountContext(chatId);

  if (!contextData.user) {
    await sendLinkedAccountRequired(bot, chatId, `${context}:unlinked`);
    return null;
  }

  if (!isAdminUser(contextData.user)) {
    await sendBotMessage(
      bot,
      chatId,
      "⛔ Fitur ini khusus admin panel yang Telegram-nya sudah tertaut.",
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(contextData.user)
      },
      { context: `${context}:forbidden` }
    );
    return null;
  }

  return { chatId, contextData };
}

async function sendBotMessage(bot, chatId, text, options = {}, meta = {}) {
  const normalizedChatId = String(chatId || "").trim();
  const normalizedText = String(text || "").trim();
  const context = normalizeTelegramContext(meta.context);
  const parseMode = Object.prototype.hasOwnProperty.call(options, "parseMode") ? options.parseMode : null;
  const startedAt = Date.now();

  if (!normalizedChatId) {
    console.warn("[TelegramBot] Message skipped because chatId is empty.", { context });
    return { ok: false, skipped: true, reason: "missing_chat_id" };
  }

  if (!normalizedText) {
    console.warn("[TelegramBot] Message skipped because text is empty.", {
      context,
      chatId: maskChatId(normalizedChatId)
    });
    return { ok: false, skipped: true, reason: "missing_text" };
  }

  const payload = {
    disable_web_page_preview: options.disableWebPagePreview !== false
  };

  if (options.replyMarkup) {
    payload.reply_markup = options.replyMarkup;
  }

  if (parseMode) {
    payload.parse_mode = parseMode;
  }

  console.log("[TelegramBot] Sending Telegram message.", {
    context,
    chatId: maskChatId(normalizedChatId),
    parseMode: parseMode || "plain",
    length: normalizedText.length,
    preview: truncateText(normalizedText)
  });

  try {
    const result = await bot.sendMessage(normalizedChatId, normalizedText, payload);
    console.log("[TelegramBot] Message delivered successfully.", {
      context,
      chatId: maskChatId(normalizedChatId),
      messageId: result?.message_id || null,
      durationMs: Date.now() - startedAt
    });
    return { ok: true, result };
  } catch (error) {
    console.warn("[TelegramBot] Message send failed.", {
      context,
      chatId: maskChatId(normalizedChatId),
      parseMode: parseMode || "plain",
      error: error?.message || String(error)
    });

    if (!parseMode || !shouldRetryWithoutMarkdown(error)) {
      throw error;
    }

    console.log("[TelegramBot] Retrying Telegram message without parse_mode.", {
      context,
      chatId: maskChatId(normalizedChatId)
    });

    const result = await bot.sendMessage(normalizedChatId, normalizedText, {
      disable_web_page_preview: options.disableWebPagePreview !== false,
      ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {})
    });

    console.log("[TelegramBot] Message delivered successfully after retry.", {
      context,
      chatId: maskChatId(normalizedChatId),
      messageId: result?.message_id || null,
      durationMs: Date.now() - startedAt
    });
    return { ok: true, result, retriedPlainText: true };
  }
}

async function sendLinkedAccountRequired(bot, chatId, context) {
  return sendBotMessage(
    bot,
    chatId,
    buildUnlinkedMessage(chatId),
    {
      parseMode: null,
      replyMarkup: buildUnlinkedInlineKeyboard()
    },
    { context }
  );
}

async function handleLinkStatus(bot, messageOrChatId) {
  const chatId = typeof messageOrChatId === "string" ? messageOrChatId : getChatIdFromMessage(messageOrChatId);
  const contextData = await resolveTelegramAccountContext(chatId);

  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:status:unlinked");
  }

  return sendBotMessage(
    bot,
    chatId,
    buildLinkStatusMessage(contextData.user),
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(contextData.user)
    },
    { context: "command:status:linked" }
  );
}

async function handleStart(bot, message) {
  const chatId = getChatIdFromMessage(message);
  const contextData = await resolveTelegramAccountContext(chatId);

  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:start:unlinked");
  }

    return sendBotMessage(
      bot,
      chatId,
      buildMenuMessage(contextData.user, contextData.purchases, contextData.topups),
      {
        parseMode: null,
        replyMarkup: buildReplyKeyboardForUser(contextData.user)
      },
      { context: "command:start:linked" }
  ).then(() =>
    sendBotMessage(
      bot,
      chatId,
      buildWelcomeQuickActions(),
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(contextData.user)
      },
      { context: "command:start:menu" }
    )
  );
}

async function handleHelp(bot, messageOrChatId) {
  const chatId = typeof messageOrChatId === "string" ? messageOrChatId : getChatIdFromMessage(messageOrChatId);
  const contextData = await resolveTelegramAccountContext(chatId);
  const helpText = contextData.user
    ? buildHelpTextForUser(contextData.user)
    : `${buildUnlinkedMessage(chatId)}\n\n${buildHelpTextForUser()}`;
  return sendBotMessage(
    bot,
    chatId,
    helpText,
    {
      parseMode: null,
      replyMarkup: contextData.user ? buildReplyKeyboardForUser(contextData.user) : buildUnlinkedInlineKeyboard()
    },
    { context: "command:help" }
  );
}

async function handleSaldo(bot, message) {
  const chatId = getChatIdFromMessage(message);
  const contextData = await resolveTelegramAccountContext(chatId);
  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:saldo:unlinked");
  }

  return sendBotMessage(
    bot,
    chatId,
    [
      "💳 Ringkasan Saldo",
      "",
      `Saldo akun Anda saat ini: ${formatCurrency(contextData.user.balance)}`,
      `📦 Total order: ${contextData.purchases.length}`,
      `💰 Total topup: ${contextData.topups.length}`
    ].join("\n"),
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(contextData.user)
    },
    { context: "command:saldo" }
  );
}

async function handleOrders(bot, message) {
  const chatId = getChatIdFromMessage(message);
  const contextData = await resolveTelegramAccountContext(chatId);
  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:orders:unlinked");
  }

  return sendBotMessage(
    bot,
    chatId,
    buildOrdersMessage(contextData.purchases),
    {
      parseMode: null,
      replyMarkup: buildOrdersInlineKeyboard(contextData.purchases)
    },
    { context: "command:orders" }
  );
}

async function handleTopups(bot, message) {
  const chatId = getChatIdFromMessage(message);
  const contextData = await resolveTelegramAccountContext(chatId);
  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:topups:unlinked");
  }

  return sendBotMessage(
    bot,
    chatId,
    buildTopupsMessage(contextData.topups),
    {
      parseMode: null,
      replyMarkup: buildTopupsInlineKeyboard(contextData.topups)
    },
    { context: "command:topups" }
  );
}

async function handleProfile(bot, message) {
  const chatId = getChatIdFromMessage(message);
  const contextData = await resolveTelegramAccountContext(chatId);
  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:profile:unlinked");
  }

  return sendBotMessage(
    bot,
    chatId,
    buildProfileMessage(contextData.user, contextData.purchases, contextData.topups),
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(contextData.user)
    },
    { context: "command:profile" }
  );
}

async function handleNotificationTargets(bot, messageOrChatId) {
  const adminContext = await requireAdminTelegramContext(bot, messageOrChatId, "command:channels");
  if (!adminContext) {
    return null;
  }

  const targets = getConfiguredNotificationTargets(adminContext.contextData.db);
  const details = await describeNotificationTargets(bot, targets);

  return sendBotMessage(
    bot,
    adminContext.chatId,
    buildNotificationTargetsMessage(targets, details),
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
    },
    { context: "command:channels" }
  );
}

async function handleResolveTelegramTargetCommand(bot, message, rawTarget) {
  const adminContext = await requireAdminTelegramContext(bot, message, "command:chatid");
  if (!adminContext) {
    return null;
  }

  const normalizedInput = String(rawTarget || "").trim();
  if (!normalizedInput) {
    return sendBotMessage(
      bot,
      adminContext.chatId,
      "🆔 Gunakan format /chatid <id|@username|link> untuk membaca target Telegram dari link atau username.\n\nContoh:\n/chatid https://t.me/namachannel",
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:chatid:missing-input" }
    );
  }

  const resolution = await resolveTelegramTarget(bot, normalizedInput);
  if (!resolution.ok) {
    return sendBotMessage(
      bot,
      adminContext.chatId,
      `⚠️ ${resolution.error}`,
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:chatid:error" }
    );
  }

  return sendBotMessage(
    bot,
    adminContext.chatId,
    buildTelegramTargetResolutionMessage(normalizedInput, resolution),
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
    },
    { context: "command:chatid" }
  );
}

async function handleAddNotificationTarget(bot, message, rawTarget) {
  const adminContext = await requireAdminTelegramContext(bot, message, "command:addchannel");
  if (!adminContext) {
    return null;
  }

  const normalizedInput = String(rawTarget || "").trim();
  if (!normalizedInput) {
    return sendBotMessage(
      bot,
      adminContext.chatId,
      "📣 Gunakan format /addchannel <id|@username|link> untuk menambah target notifikasi.\n\nContoh:\n/addchannel -1001234567890\n/addchannel https://t.me/namachannel",
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:addchannel:missing-input" }
    );
  }

  const resolution = await resolveTelegramTarget(bot, normalizedInput);
  if (!resolution.ok) {
    return sendBotMessage(
      bot,
      adminContext.chatId,
      `⚠️ ${resolution.error}`,
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:addchannel:error" }
    );
  }

  const saveResult = await updateDb((db) => {
    const currentTargets = getConfiguredNotificationTargets(db);
    const nextTarget = normalizeTelegramRecipient(resolution.target);
    if (currentTargets.includes(nextTarget)) {
      return {
        added: false,
        target: nextTarget,
        targets: currentTargets
      };
    }

    db.siteSettings.telegramNotificationTargets = normalizeTelegramRecipientList([...currentTargets, nextTarget]);
    db.siteSettings.updatedAt = new Date().toISOString();

    return {
      added: true,
      target: nextTarget,
      targets: db.siteSettings.telegramNotificationTargets
    };
  });

  const responseLines = saveResult?.added
    ? [
        "✅ Target notifikasi berhasil ditambahkan.",
        `Target: ${saveResult.target}`
      ]
    : [
        "ℹ️ Target ini sudah ada di daftar notifikasi.",
        `Target: ${saveResult?.target || normalizeTelegramRecipient(resolution.target)}`
      ];

  if (resolution.title) {
    responseLines.push(`Nama: ${resolution.title}`);
  }

  if (resolution.chatType) {
    responseLines.push(`Tipe: ${formatTelegramChatType(resolution.chatType)}`);
  }

  if (!resolution.resolved) {
    responseLines.push(
      "",
      "⚠️ Target berhasil disimpan, tapi bot belum bisa memverifikasi langsung.",
      "Pastikan bot sudah menjadi admin/member di channel atau group tujuan."
    );
  }

  responseLines.push("", "Ketik /channels untuk melihat daftar target yang aktif.");

  return sendBotMessage(
    bot,
    adminContext.chatId,
    responseLines.join("\n"),
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
    },
    { context: "command:addchannel" }
  );
}

async function handleRemoveNotificationTarget(bot, message, rawTarget) {
  const adminContext = await requireAdminTelegramContext(bot, message, "command:removechannel");
  if (!adminContext) {
    return null;
  }

  const normalizedInput = String(rawTarget || "").trim();
  if (!normalizedInput) {
    return sendBotMessage(
      bot,
      adminContext.chatId,
      "🗑️ Gunakan format /removechannel <id|@username|link> untuk menghapus target notifikasi.\n\nContoh:\n/removechannel -1001234567890",
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:removechannel:missing-input" }
    );
  }

  const resolution = await resolveTelegramTarget(bot, normalizedInput);
  if (!resolution.ok) {
    return sendBotMessage(
      bot,
      adminContext.chatId,
      `⚠️ ${resolution.error}`,
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:removechannel:error" }
    );
  }

  const removeTarget = normalizeTelegramRecipient(resolution.target);
  const saveResult = await updateDb((db) => {
    const currentTargets = getConfiguredNotificationTargets(db);
    const nextTargets = currentTargets.filter((item) => item !== removeTarget);
    const removed = nextTargets.length !== currentTargets.length;

    if (removed) {
      db.siteSettings.telegramNotificationTargets = nextTargets;
      db.siteSettings.updatedAt = new Date().toISOString();
    }

    return {
      removed,
      target: removeTarget,
      targets: nextTargets
    };
  });

  return sendBotMessage(
    bot,
    adminContext.chatId,
    saveResult?.removed
      ? `✅ Target notifikasi dihapus.\nTarget: ${saveResult.target}\n\nKetik /channels untuk melihat daftar terbaru.`
      : `ℹ️ Target itu tidak ditemukan di daftar notifikasi.\nTarget: ${removeTarget}`,
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
    },
    { context: "command:removechannel" }
  );
}

async function handleMaintenanceSettings(bot, message, statusInput) {
  const adminContext = await requireAdminTelegramContext(bot, message, "command:settings");
  if (!adminContext) {
    return null;
  }

  const normalizedInput = String(statusInput || "").trim().toLowerCase();
  const isEnablingMaintenance = normalizedInput === "true" || normalizedInput === "1" || normalizedInput === "yes";
  const isDisablingMaintenance = normalizedInput === "false" || normalizedInput === "0" || normalizedInput === "no";

  if (!statusInput) {
    const db = adminContext.contextData.db;
    const currentStatus = Boolean(db?.siteSettings?.maintenanceEnabled);
    return sendBotMessage(
      bot,
      adminContext.chatId,
      buildMaintenanceSettingsMessage(currentStatus),
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:settings:view" }
    );
  }

  if (!isEnablingMaintenance && !isDisablingMaintenance) {
    return sendBotMessage(
      bot,
      adminContext.chatId,
      "⚠️ Format tidak valid.\nGunakan: /settings true (aktifkan) atau /settings false (nonaktifkan)",
      {
        parseMode: null,
        replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
      },
      { context: "command:settings:invalid" }
    );
  }

  const saveResult = await updateDb((db) => {
    const oldStatus = Boolean(db?.siteSettings?.maintenanceEnabled);
    db.siteSettings.maintenanceEnabled = isEnablingMaintenance;
    db.siteSettings.updatedAt = new Date().toISOString();

    return {
      changed: oldStatus !== isEnablingMaintenance,
      previousStatus: oldStatus,
      newStatus: isEnablingMaintenance
    };
  });

  const statusEmoji = isEnablingMaintenance ? "🔴" : "🟢";
  const statusText = isEnablingMaintenance ? "AKTIF" : "NONAKTIF";

  const responseLines = saveResult?.changed
    ? [
        `${statusEmoji} Maintenance mode berhasil diubah!`,
        `Sebelumnya: ${saveResult.previousStatus ? "🔴 AKTIF" : "🟢 NONAKTIF"}`,
        `Sekarang: ${statusEmoji} ${statusText}`
      ]
    : [
        `ℹ️ Maintenance mode sudah dalam status ${statusEmoji} ${statusText}`,
        "Tidak ada perubahan."
      ];

  if (isEnablingMaintenance) {
    responseLines.push("", "⚠️ Aplikasi ditutup untuk maintenance. User tidak bisa akses.");
  } else {
    responseLines.push("", "✅ Aplikasi kembali normal. User bisa akses.");
  }

  return sendBotMessage(
    bot,
    adminContext.chatId,
    responseLines.join("\n"),
    {
      parseMode: null,
      replyMarkup: buildLinkedInlineKeyboardForUser(adminContext.contextData.user)
    },
    { context: "command:settings" }
  );
}

async function handleOrderDetail(bot, message, orderIdentifier) {
  const chatId = getChatIdFromMessage(message);
  const contextData = await resolveTelegramAccountContext(chatId);
  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:order-detail:unlinked");
  }

  const normalizedIdentifier = String(orderIdentifier || "").trim();
  if (!normalizedIdentifier) {
    return sendBotMessage(
      bot,
      chatId,
      "📌 Gunakan format /order <orderId> untuk melihat detail order tertentu.\n\nContoh: /order 123456789",
      {
        parseMode: null,
        replyMarkup: buildOrdersInlineKeyboard(contextData.purchases)
      },
      { context: "command:order-detail:missing-id" }
    );
  }

  const purchase =
    contextData.purchases.find((item) => String(item.orderId || "").trim() === normalizedIdentifier) ||
    contextData.purchases.find((item) => String(item.id || "").trim() === normalizedIdentifier);

  return sendBotMessage(
    bot,
    chatId,
    buildOrderDetailMessage(purchase),
    {
      parseMode: null,
      replyMarkup: buildOrdersInlineKeyboard(contextData.purchases)
    },
    { context: "command:order-detail" }
  );
}

async function handleTopupDetail(bot, message, topupIdentifier) {
  const chatId = getChatIdFromMessage(message);
  const contextData = await resolveTelegramAccountContext(chatId);
  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "command:topup-detail:unlinked");
  }

  const normalizedIdentifier = String(topupIdentifier || "").trim();
  if (!normalizedIdentifier) {
    return sendBotMessage(
      bot,
      chatId,
      "📌 Gunakan format /topup <topupId> untuk melihat detail topup tertentu.\n\nContoh: /topup topup_12345",
      {
        parseMode: null,
        replyMarkup: buildTopupsInlineKeyboard(contextData.topups)
      },
      { context: "command:topup-detail:missing-id" }
    );
  }

  const topup =
    contextData.topups.find((item) => String(item.id || "").trim() === normalizedIdentifier) ||
    contextData.topups.find((item) => String(item.orderId || "").trim() === normalizedIdentifier);

  return sendBotMessage(
    bot,
    chatId,
    buildTopupDetailMessage(topup),
    {
      parseMode: null,
      replyMarkup: buildTopupsInlineKeyboard(contextData.topups)
    },
    { context: "command:topup-detail" }
  );
}

function parseCommandPayload(text) {
  const normalizedText = String(text || "").trim();
  if (!normalizedText.startsWith("/")) {
    return { command: "", arg: "" };
  }

  const [head, ...rest] = normalizedText.split(/\s+/);
  const command = String(head || "")
    .replace(/^\/+/, "")
    .split("@")[0]
    .toLowerCase();

  return {
    command,
    arg: rest.join(" ").trim()
  };
}

async function handleTextMessage(bot, message) {
  if (!isPrivateChat(message)) {
    return;
  }

  const chatId = getChatIdFromMessage(message);
  const text = String(message?.text || "").trim();
  if (!chatId || !text) {
    return;
  }

  console.log("[TelegramBot] Incoming Telegram message.", {
    chatId: maskChatId(chatId),
    text: truncateText(text, 80)
  });

  const { command, arg } = parseCommandPayload(text);
  if (command) {
    if (command === "start" || command === "menu") return handleStart(bot, message);
    if (command === "help") return handleHelp(bot, message);
    if (command === "status" || command === "link" || command === "tautan") return handleLinkStatus(bot, message);
    if (command === "saldo") return handleSaldo(bot, message);
    if (command === "orders" || command === "riwayat") return handleOrders(bot, message);
    if (command === "order") return handleOrderDetail(bot, message, arg);
    if (command === "topups") return handleTopups(bot, message);
    if (command === "topup") return handleTopupDetail(bot, message, arg);
    if (command === "me" || command === "profile" || command === "profil") return handleProfile(bot, message);
    if (command === "channels" || command === "channel" || command === "notifchannel") return handleNotificationTargets(bot, message);
    if (command === "addchannel") return handleAddNotificationTarget(bot, message, arg);
    if (command === "removechannel" || command === "delchannel") return handleRemoveNotificationTarget(bot, message, arg);
    if (command === "chatid" || command === "resolvechannel") return handleResolveTelegramTargetCommand(bot, message, arg);
    if (command === "settings" || command === "setenablemaintenance") return handleMaintenanceSettings(bot, message, arg);

    return sendBotMessage(
      bot,
      chatId,
      "🤔 Perintah belum dikenali.\nGunakan /help atau pilih tombol menu di bawah ya.",
      {
        parseMode: null,
        replyMarkup: buildReplyKeyboardForUser()
      },
      { context: "command:unknown" }
    );
  }

  const normalized = normalizeText(text);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.menu)) return handleStart(bot, message);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.help)) return handleHelp(bot, message);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.linkStatus)) return handleLinkStatus(bot, message);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.saldo)) return handleSaldo(bot, message);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.orders)) return handleOrders(bot, message);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.topups)) return handleTopups(bot, message);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.profile)) return handleProfile(bot, message);
  if (normalized === normalizeText(MAIN_MENU_BUTTONS.notificationTargets)) return handleNotificationTargets(bot, message);

  const contextData = await resolveTelegramAccountContext(chatId);
  if (!contextData.user) {
    return sendLinkedAccountRequired(bot, chatId, "message:unknown:unlinked");
  }

  return sendBotMessage(
    bot,
    chatId,
    "🤖 Pesan belum dikenali.\nSilakan gunakan tombol menu atau ketik /help.",
    {
      parseMode: null,
      replyMarkup: buildReplyKeyboardForUser(contextData.user)
    },
    { context: "message:unknown" }
  );
}

async function handleCallbackQuery(bot, query) {
  const data = String(query?.data || "").trim();
  const chatId = getChatIdFromMessage(query?.message);
  if (!data || !chatId) {
    return;
  }

  console.log("[TelegramBot] Incoming callback query.", {
    chatId: maskChatId(chatId),
    data
  });

  try {
    await bot.answerCallbackQuery(query.id);
  } catch (error) {
    console.warn("[TelegramBot] Failed to answer callback query.", {
      chatId: maskChatId(chatId),
      data,
      error: error?.message || String(error)
    });
  }

  if (data.startsWith("menu:")) {
    const menuAction = data.slice("menu:".length);
    if (menuAction === "start" || menuAction === "menu") return handleStart(bot, query.message);
    if (menuAction === "help") return handleHelp(bot, chatId);
    if (menuAction === "link-status") return handleLinkStatus(bot, query.message);
    if (menuAction === "saldo") return handleSaldo(bot, query.message);
    if (menuAction === "orders") return handleOrders(bot, query.message);
    if (menuAction === "topups") return handleTopups(bot, query.message);
    if (menuAction === "profile") return handleProfile(bot, query.message);
    if (menuAction === "notify-targets") return handleNotificationTargets(bot, query.message);
  }

  if (data.startsWith("order:")) {
    return handleOrderDetail(bot, query.message, data.slice("order:".length));
  }

  if (data.startsWith("topup:")) {
    return handleTopupDetail(bot, query.message, data.slice("topup:".length));
  }

  return sendBotMessage(
    bot,
    chatId,
    "⚠️ Aksi tombol ini belum tersedia.\nGunakan /start untuk kembali ke menu utama.",
    {
      parseMode: null,
      replyMarkup: buildReplyKeyboardForUser()
    },
    { context: "callback:unknown" }
  );
}

function bindBotHandlers(bot) {
  const state = getBotState();
  if (state.handlersBound) {
    return;
  }

  bot.on("message", async (message) => {
    try {
      await handleTextMessage(bot, message);
    } catch (error) {
      console.error("[TelegramBot] Error handling incoming message.", {
        chatId: maskChatId(getChatIdFromMessage(message)),
        error: error?.message || String(error)
      });
    }
  });

  bot.on("callback_query", async (query) => {
    try {
      await handleCallbackQuery(bot, query);
    } catch (error) {
      console.error("[TelegramBot] Error handling callback query.", {
        chatId: maskChatId(getChatIdFromMessage(query?.message)),
        error: error?.message || String(error)
      });
    }
  });

  bot.on("polling_error", (error) => {
    const errorData = {
      message: error?.message || String(error),
      code: error?.code || error?.error?.code || "UNKNOWN"
    };

    // Unpack AggregateError if available (Node 18+)
    if (error?.error instanceof AggregateError) {
      errorData.aggregateErrors = error.error.errors.map(e => ({
        message: e?.message || String(e),
        code: e?.code || "UNKNOWN"
      }));
    } else if (error instanceof AggregateError) {
      errorData.aggregateErrors = error.errors.map(e => ({
        message: e?.message || String(e),
        code: e?.code || "UNKNOWN"
      }));
    }

    console.error("[TelegramBot] Polling error.", errorData);

    // Auto-restart on transient network errors (ETIMEDOUT, EAI_AGAIN, ENOTFOUND, ECONNRESET)
    const isFatal = errorData.code === "EFATAL";
    const isNetworkError = /ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNRESET|ECONNREFUSED/i.test(errorData.message);

    if (isFatal && isNetworkError) {
      const state = getBotState();
      if (!state._restartScheduled) {
        state._restartScheduled = true;
        state._restartAttempt = (state._restartAttempt || 0) + 1;
        // Exponential backoff: 5s, 10s, 20s, 40s, max 60s
        const delayMs = Math.min(5_000 * Math.pow(2, state._restartAttempt - 1), 60_000);
        console.warn(`[TelegramBot] Network error detected — scheduling polling restart in ${delayMs / 1000}s (attempt #${state._restartAttempt})...`);

        setTimeout(async () => {
          state._restartScheduled = false;
          try {
            await state.bot.stopPolling();
          } catch {
            // ignore stop errors
          }
          state.pollingStarted = false;
          state.startPromise = null;
          try {
            await state.bot.startPolling({ restart: true });
            state.pollingStarted = true;
            state._restartAttempt = 0; // reset on success
            console.log("[TelegramBot] Polling restarted successfully after network error.");
          } catch (restartErr) {
            console.error("[TelegramBot] Failed to restart polling.", {
              error: restartErr?.message || String(restartErr)
            });
          }
        }, delayMs);
      }
    }
  });

  bot.on("webhook_error", (error) => {
    console.error("[TelegramBot] Webhook error.", {
      error: error?.message || String(error)
    });
  });

  state.handlersBound = true;
  console.log("[TelegramBot] Bot handlers registered.");
}

export function ensureTelegramBotStarted(options = {}) {
  const context = normalizeTelegramContext(options.reason || "startup");

  if (!TELEGRAM_BOT_TOKEN) {
    console.warn("[TelegramBot] Bot startup skipped because TELEGRAM_BOT_TOKEN is missing.", { context });
    return null;
  }

  const state = getBotState();
  if (!state.bot) {
    state.bot = new TelegramBot(TELEGRAM_BOT_TOKEN, {
      polling: false,
      request: {
        agentOptions: {
          family: 4
        }
      }
    });
    console.log("[TelegramBot] Bot client created.", {
      context,
      username: TELEGRAM_BOT_USERNAME || null
    });
  }

  bindBotHandlers(state.bot);

  if (state.pollingStarted) {
    return state.bot;
  }

  if (!state.startPromise) {
    console.log("[TelegramBot] Starting polling.", { context });
    
    // Handlers are bound in bindBotHandlers, which includes polling_error
    // No need to add duplicate listeners here.
    if (!state.handlersBound) {
      state.bot.on("error", (error) => {
        console.error("[TelegramBot] Fatal bot error.", {
          message: error?.message || String(error)
        });
      });
    }

    state.startPromise = state.bot
      .startPolling({
        restart: true
      })
      .then(() => {
        state.pollingStarted = true;
        console.log("[TelegramBot] Polling started successfully.", { context });
      })
      .catch((error) => {
        state.startPromise = null;
        console.error("[TelegramBot] Failed to start polling.", {
          context,
          error: error?.message || String(error)
        });
      });
  }

  return state.bot;
}

export async function sendTelegramMessage(chatId, text, options = {}) {
  const context = normalizeTelegramContext(options.context);
  const bot = ensureTelegramBotStarted({ reason: `send:${context}` });
  if (!bot) {
    return { ok: false, skipped: true, reason: "missing_token" };
  }

  const requestMetadataText = formatRequestMetadataText(options.requestMetadata);
  const messageText = requestMetadataText ? `${text}\n\n${requestMetadataText}` : text;

  return sendBotMessage(
    bot,
    chatId,
    messageText,
    {
      parseMode: Object.prototype.hasOwnProperty.call(options, "parseMode") ? options.parseMode : null,
      replyMarkup: options.replyMarkup,
      disableWebPagePreview: options.disableWebPagePreview
    },
    { context }
  );
}

export function extractAdminOnlyTelegramIds(source) {
  const users = Array.isArray(source) ? source : source?.users;
  return Array.isArray(users)
    ? users
        .filter((user) => user?.role === "admin" && user?.telegramId)
        .map((user) => String(user.telegramId || "").trim())
        .filter(Boolean)
    : [];
}

export function extractChannelTargets(source) {
  return getConfiguredNotificationTargets(source);
}

export async function notifyAdmins(source, text, options = {}) {
  const recipients = Array.isArray(source)
    ? [...new Set(source.map((item) => String(item || "").trim()).filter(Boolean))]
    : extractAdminOnlyTelegramIds(source);
  const context = normalizeTelegramContext(options.context || "admin-notify");

  if (recipients.length === 0) {
    console.log("[TelegramBot] No admin Telegram recipients found.", { context });
    return [];
  }

  console.log("[TelegramBot] Sending admin Telegram notification.", {
    context,
    recipientCount: recipients.length,
    recipients: recipients.map((recipient) => maskChatId(recipient))
  });

  const results = await Promise.allSettled(
    recipients.map((recipient, index) =>
      sendTelegramMessage(recipient, text, {
        context: `${context}:admin_${index + 1}`,
        parseMode: options.parseMode,
        disableWebPagePreview: options.disableWebPagePreview,
        requestMetadata: options.requestMetadata
      })
    )
  );

  const successCount = results.filter((item) => item.status === "fulfilled").length;
  const failureCount = results.length - successCount;

  console.log("[TelegramBot] Admin notification finished.", {
    context,
    successCount,
    failureCount,
    failedRecipients: results
      .map((item, index) => ({ item, recipient: recipients[index] }))
      .filter(({ item }) => item.status === "rejected")
      .map(({ recipient }) => maskChatId(recipient))
  });

  return results;
}

export async function notifyChannels(source, text, options = {}) {
  const recipients = Array.isArray(source)
    ? [...new Set(source.map((item) => String(item || "").trim()).filter(Boolean))]
    : extractChannelTargets(source);
  const context = normalizeTelegramContext(options.context || "channel-notify");

  if (recipients.length === 0) {
    return [];
  }

  return Promise.allSettled(
    recipients.map((recipient, index) =>
      sendTelegramMessage(recipient, text, {
        context: `${context}:${index + 1}`,
        parseMode: options.parseMode,
        disableWebPagePreview: options.disableWebPagePreview,
        requestMetadata: options.requestMetadata
      })
    )
  );
}

export const TelegramTemplates = {
  depositSuccess: (userName, amount, method) =>
    `💰 Deposit Berhasil!\n\nHalo ${userName}.\nSaldo Anda baru saja bertambah sebesar ${formatCurrency(amount)} melalui ${method}.\n\n✨ Dana sudah masuk dan siap dipakai untuk order.`,
  adminDepositNotify: (userName, amount, method) =>
    `📥 Deposit Masuk (Admin)\n\n👤 User: ${userName}\n💵 Jumlah: ${formatCurrency(amount)}\n🏦 Metode: ${method}\n✅ Status: Berhasil`,
  channelDepositNotify: (userName, amount) =>
    `💳 Riwayat Deposit\n\n👤 User: ${maskUsername(userName)}\n💰 Nominal: ${formatCurrency(amount)}\n✅ Status: Sukses\n\n✨ Terima kasih telah melakukan pengisian saldo!`,
  otpReceived: (appName, number, otp, country) =>
    `📩 OTP Masuk!\n\n🧩 Aplikasi: ${appName}\n🌍 Negara: ${country || "Unknown"}\n📱 Nomor: ${number}\n🔐 OTP: ${formatMaskedOtp(otp)}\n\n⚡ Kode disensor demi keamanan. Cek detail order di dashboard bila diperlukan.`,
  adminOtpNotify: (userName, appName, number, otp, country) =>
    `📩 OTP Masuk (Admin)!\n\n🧩 Aplikasi: ${appName}\n🌍 Negara: ${country || "Unknown"}\n📱 Nomor: ${number}\n🔐 OTP: ${otp}\n👤 User: ${userName}`,
  channelOtpNotify: (appName, number, otp, country) =>
    `📩 Real-time OTP History\n\n🧩 Aplikasi: ${appName}\n🌍 Negara: ${country || "Unknown"}\n📱 Nomor: ${maskNumber(number)}\n🔐 OTP: ${maskOtp(otp)}\n\n✅ Transaksi Berhasil!`,
  loginVerification: (otp) =>
    `🔐 Verifikasi Login\n\nKode OTP login Anda adalah: ${otp}\n\nJangan bagikan kode ini kepada siapa pun. Kode ini berlaku selama 10 menit.`,
  adminReviewNotify: (userName, rating, comment, appName, orderId, country) =>
    `⭐️ Review Baru!\n\n👤 User: ${userName}\n💠 Layanan: ${appName}\n🌍 Negara: ${country || "-"}\n🆔 Order: ${orderId || "-"}\n📊 Rating: ${"⭐️".repeat(rating)}\n💬 Pesan: ${comment || "-"}`,
  channelReviewNotify: (userName, rating, comment, appName, country) =>
    `⭐️ Review Customer Baru\n\n👤 User: ${maskUsername(userName)}\n💠 Layanan: ${appName}\n🌍 Negara: ${country || "-"}\n📊 Rating: ${"⭐️".repeat(rating)}\n💬 Pesan: ${comment || "-"}`,
  adminNewUserNotify: (name, email) =>
    `👤 User Baru Terdaftar!\n\n📄 Nama: ${name}\n📧 Email: ${email}\n🕒 Waktu: ${new Date().toLocaleString("id-ID")}`,
  adminNewTopupNotify: (userName, amount, method, orderId) =>
    `💰 Permintaan Topup Baru!\n\n👤 User: ${userName}\n💵 Jumlah: ${formatCurrency(amount)}\n🏦 Metode: ${String(method).toUpperCase()}\n🆔 ID: ${orderId}\n\n⏳ Menunggu pembayaran dari user.`,
  adminNewOrderNotify: (userName, appName, country, number, price, orderId) =>
    `🛒 NEW ORDER (Admin)\n\n👤 User: ${userName}\n🧩 Layanan: ${appName}\n🌍 Negara: ${country}\n📱 Nomor: ${number}\n💵 Harga: ${formatCurrency(price)}\n🆔 ID: ${orderId}`,
  channelNewOrderNotify: (userName, appName, country, number) =>
    `🛒 New Order History\n\n👤 User: ${maskUsername(userName)}\n🧩 Layanan: ${appName}\n🌍 Negara: ${country}\n📱 Nomor: ${maskNumber(number)}\n✅ Status: Waiting OTP...`
};
