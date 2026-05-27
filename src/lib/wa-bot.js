import fs from "fs";
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState as createMultiFileAuthState,
  downloadContentFromMessage,
  generateWAMessageFromContent
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode";
import { resolveDataPath } from "@/lib/runtime-paths";
import { readDb, readDbReadonly, updateDb } from "@/lib/db";
import { getSiteSettingsFromDb } from "@/lib/site-settings";
import { Groq } from "groq-sdk";
import { getConfiguredSiteUrl } from "@/lib/site-url";
import { sendWhatsAppVerificationEmail } from "@/lib/email";

let sock = null;
let qrDataUrl = null;
let connectionStatus = "disconnected";
let botNumber = null;
let isConnecting = false;
let isSending = false;
let isSyncing = false;
let isFullyReady = false;
let retryCount = 0;
let pairingCode = null;

const pendingVerifications = new Map();

const MAX_RETRIES = 5;
const SESSION_DIR = resolveDataPath("wa_session");

function ensureSessionDir() {
  if (!fs.existsSync(SESSION_DIR)) {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
  }
}

function closeSocket() {
  if (!sock) {
    return;
  }

  try {
    sock.ev.removeAllListeners("connection.update");
    sock.ev.removeAllListeners("creds.update");
    sock.ev.removeAllListeners("messaging.history-set");
    sock.ev.removeAllListeners("messages.upsert");
    sock.ev.removeAllListeners("messages.update");
    sock.end?.(undefined);
  } catch {
  }
}

function markReady() {
  isSyncing = false;
  connectionStatus = "connected";
  isFullyReady = true;
}

async function downloadMedia(message, type) {
  const stream = await downloadContentFromMessage(message, type);
  let buffer = Buffer.from([]);
  for await (const chunk of stream) {
    buffer = Buffer.concat([buffer, chunk]);
  }
  return buffer;
}

export async function startWABot(forceStart = false) {
  console.log("[WA-BOT] startWABot called", { forceStart, isConnecting, connectionStatus });
  
  if (isConnecting || (sock && (connectionStatus === "connected" || connectionStatus === "synchronizing"))) {
    console.log("[WA-BOT] Already active or connecting, returning existing socket");
    return sock;
  }

  isConnecting = true;
  connectionStatus = "connecting";
  console.log("[WA-BOT] Starting bot initialization");

  try {
    ensureSessionDir();
    const { state, saveCreds } = await createMultiFileAuthState(SESSION_DIR);

    if (state.creds.me) {
      botNumber = String(state.creds.me.id || "").split(":")[0] || botNumber;
    } else if (!state.creds.registered && !forceStart) {
      connectionStatus = "disconnected";
      return sock;
    }

    closeSocket();
    const { version } = await fetchLatestBaileysVersion();

    const db = await readDbReadonly();
    const settings = getSiteSettingsFromDb(db);
    const connectionMethod = settings.waConnectionMethod || "QR";
    const pairingNumber = settings.waPairingNumber?.replace(/\D/g, "");

    sock = makeWASocket({
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "silent" }))
      },
      browser: ["wa bot", "Safari", "17.0"],
      version,
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 10_000,
      keepAliveIntervalMs: 30_000,
      emitOwnEvents: true,
      generateHighQualityLinkPreview: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      markOnlineOnConnect: true,
      fireInitQueries: false,
      getMessage: async () => null
    });

    if (connectionMethod === "PAIRING" && !state.creds.registered && pairingNumber) {
      console.log("[WA-BOT] Requesting pairing code for:", pairingNumber);

      const requestPairingWithRetry = async () => {
        const MAX_PAIRING_RETRIES = 5;
        const RETRY_DELAY_MS = 3_000;

        for (let attempt = 1; attempt <= MAX_PAIRING_RETRIES; attempt++) {
          try {
            const CUSTOM_PAIRING_CODE = "ARYA4500";
            const raw = await sock.requestPairingCode(pairingNumber, CUSTOM_PAIRING_CODE);
            const normalized = String(raw || "").replace(/\W/g, "").toUpperCase();
            pairingCode = normalized.length >= 8
              ? `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}`
              : normalized || raw;
            console.log(`[WA-BOT] Pairing code (attempt ${attempt}): ${pairingCode}`);
            return;
          } catch (err) {
            console.warn(`[WA-BOT] Pairing code request failed (attempt ${attempt}/${MAX_PAIRING_RETRIES}):`, err?.message || err);
            if (attempt < MAX_PAIRING_RETRIES) {
              await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
            } else {
              console.error("[WA-BOT] All pairing code attempts exhausted. Switch to QR mode if issue persists.");
            }
          }
        }
      };

      setTimeout(requestPairingWithRetry, 5_000);
    }

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;
      console.log("[WA-BOT] Connection update received", { connection, hasQr: !!qr, hasDisconnect: !!lastDisconnect });

      if (qr) {
        console.log("[WA-BOT] QR code generated, awaiting scan...");
        qrDataUrl = await qrcode.toDataURL(qr, { scale: 8, margin: 2 });
        connectionStatus = "awaiting_scan";
        pairingCode = null;
        isFullyReady = false;
        isSyncing = false;
      }

      if (connection === "connecting") {
        console.log("[WA-BOT] Connection status: connecting");
        connectionStatus = "connecting";
        isFullyReady = false;
        return;
      }

      if (connection === "open") {
        console.log("[WA-BOT] Connection status: open, starting sync");
        retryCount = 0;
        qrDataUrl = null;
        pairingCode = null;
        connectionStatus = "synchronizing";
        isSyncing = true;
        isFullyReady = false;
        botNumber = String(sock.user?.id || "").split(":")[0] || botNumber;
        console.log("[WA-BOT] Bot number:", botNumber);

        setTimeout(() => {
          if (connectionStatus === "synchronizing") {
            markReady();
          }
        }, 15_000);
        return;
      }

      if (connection === "close") {
        const reason = lastDisconnect?.error?.output?.statusCode;
        console.warn("[WA-BOT] Connection closed", { reason, connectionStatus: "disconnected" });
        connectionStatus = "disconnected";
        qrDataUrl = null;
        pairingCode = null;
        isFullyReady = false;
        isSyncing = false;

        if (reason === DisconnectReason.loggedOut) {
          console.warn("[WA-BOT] Bot logged out, clearing session");
          botNumber = null;
          try {
            fs.rmSync(SESSION_DIR, { recursive: true, force: true });
          } catch {
          }
          return;
        }

        if (retryCount < MAX_RETRIES) {
          retryCount += 1;
          console.log(`[WA-BOT] Attempting reconnect (${retryCount}/${MAX_RETRIES}) in 5 seconds...`);
          setTimeout(() => {
            startWABot(true).catch((error) => {
              console.error("[WA-BOT] Reconnect failed:", error?.message || error);
            });
          }, 5_000);
        } else {
          console.error("[WA-BOT] Max reconnection attempts reached");
        }
      }
    });

    sock.ev.on("messaging.history-set", () => {
      console.log("[WA-BOT] Message history synced");
      if (connectionStatus === "synchronizing") {
        console.log("[WA-BOT] Marking bot as ready");
        markReady();
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      console.log("[WA-BOT] messages.upsert event received", { type, messageCount: messages?.length || 0, connectionStatus });
      
      if (type !== "notify") {
        console.log("[WA-BOT] Ignoring non-notify message type:", type);
        return;
      }

      console.log("[WA-BOT] Processing", messages?.length || 0, "notify messages");
      for (const m of messages) {
        try {
          if (!m.message || m.key.fromMe) {
            console.log("[WA-BOT] Skipping message - no message content or own message");
            continue;
          }

          const remoteJid = m.key.remoteJid;
          const isPrivate = remoteJid.endsWith("@s.whatsapp.net") || remoteJid.endsWith("@lid");
          
          console.log("[WA-BOT] Message check", { remoteJid, isPrivate });

          if (!isPrivate) {
            console.log("[WA-BOT] Skipping non-private message");
            continue;
          }

          const text = 
            m.message.conversation || 
            m.message.extendedTextMessage?.text || 
            m.message.imageMessage?.caption || 
            m.message.videoMessage?.caption || 
            m.message.documentMessage?.caption || 
            m.message.buttonsResponseMessage?.selectedButtonId ||
            m.message.listResponseMessage?.singleSelectReply?.selectedRowId ||
            "";

          const hasImage = !!m.message.imageMessage;
          
          if (!text && !hasImage) {
            console.log("[WA-BOT] Skipping message - no text content and no image");
            continue;
          }

          const pushName = m.pushName || "";

          const sender = remoteJid;
          
          const senderNumber = remoteJid.includes("@") ? remoteJid.split("@")[0].replace(/\D/g, "") : remoteJid.replace(/\D/g, "");
          
          const senderNumberNormalized = normalizePhonenumber(senderNumber);

          console.log(`[WA-BOT] Private message from ${pushName || senderNumberNormalized}: ${text.slice(0, 100)}${text.length > 100 ? "..." : ""}${hasImage ? " [IMAGE]" : ""}`);

          const cleanText = text.trim();

          const pending = pendingVerifications.get(senderNumberNormalized);
          if (pending) {
            if (Date.now() > pending.expiresAt) {
              pendingVerifications.delete(senderNumberNormalized);
              await sendWAMessage(sender, "Maaf, batas waktu verifikasi penautan akun Anda (10 menit) telah habis. Silakan ketik ulang perintah tautkan untuk memulai kembali.", { quoted: m });
              continue;
            } else {
              const quotedMessageId = m.message?.extendedTextMessage?.contextInfo?.stanzaId;
              const isReplyToOtpMsg = pending.messageId && quotedMessageId === pending.messageId;

              const otpMatch = cleanText.match(/\b\d{6}\b/);
              const extractedCode = otpMatch ? otpMatch[0] : "";

              const isCorrectCode = (cleanText === pending.code) || (extractedCode === pending.code);

              if (isCorrectCode) {
                const db = await readDb();
                const foundUser = db.users.find(u => u.id === pending.userId);
                if (foundUser) {
                  const alreadyLinkedUserCheck = db.users.find(u => {
                    if (!u.whatsapp) return false;
                    return normalizePhonenumber(u.whatsapp) === senderNumberNormalized;
                  });
                  if (alreadyLinkedUserCheck && alreadyLinkedUserCheck.id !== foundUser.id) {
                    await sendWAMessage(sender, `Nomor WhatsApp ini sudah tertaut ke akun lain (${alreadyLinkedUserCheck.email}). Untuk mengganti, putuskan tautan lama lebih dulu melalui website.`, { quoted: m });
                    pendingVerifications.delete(senderNumberNormalized);
                    continue;
                  }

                  await updateDb((dbData) => {
                    const u = dbData.users.find(user => user.id === foundUser.id);
                    if (u) {
                      u.whatsapp = senderNumberNormalized;
                    }
                  });

                  await sendWAMessage(sender, `Selamat! Akun ARYANOKOS Anda (${foundUser.name} - ${foundUser.email}) berhasil ditautkan dengan WhatsApp ini.\n\nSekarang Anda bisa menanyakan:\n- Saldo akun\n- Riwayat pesanan\n- Status transaksi\n- Dan banyak lagi!\n\nCoba tanya: saldo saya berapa?`, { quoted: m });
                } else {
                  await sendWAMessage(sender, "Maaf, terjadi kesalahan. Data akun tidak ditemukan.", { quoted: m });
                }
                pendingVerifications.delete(senderNumberNormalized);
                continue;
              } else if (cleanText.toLowerCase() === "batal" || cleanText.toLowerCase() === "/batal") {
                await sendWAMessage(sender, "Permintaan penautan akun berhasil dibatalkan.", { quoted: m });
                pendingVerifications.delete(senderNumberNormalized);
                continue;
              } else if (/^\d{6}$/.test(cleanText) || (isReplyToOtpMsg && extractedCode)) {
                await sendWAMessage(sender, "Kode verifikasi yang Anda masukkan salah. Silakan periksa kembali email Anda atau ketik batal untuk membatalkan.", { quoted: m });
                continue;
              } else {
                await sendWAMessage(sender, `Anda memiliki permintaan penautan akun yang tertunda untuk email ${pending.email}. Silakan BALAS/REPLY pesan verifikasi sebelumnya dengan memasukkan kode verifikasi 6 digit yang dikirim ke email Anda, atau ketik batal untuk membatalkan.`, { quoted: m });
                continue;
              }
            }
          }

          const checkDb = await readDbReadonly();
          const alreadyLinkedUser = checkDb.users.find(u => {
            if (!u.whatsapp) return false;
            return normalizePhonenumber(u.whatsapp) === senderNumberNormalized;
          });

          if (cleanText.toLowerCase() === "tautkan" || cleanText.toLowerCase() === "hubungkan" || cleanText.toLowerCase() === "/tautkan" || cleanText.toLowerCase() === "/hubungkan") {
            if (alreadyLinkedUser) {
              await sendWAMessage(sender, `WhatsApp ini sudah tertaut ke akun ARYANOKOS:\nNama: ${alreadyLinkedUser.name}\nEmail: ${alreadyLinkedUser.email}\nSaldo: Rp ${Number(alreadyLinkedUser.balance || 0).toLocaleString("id-ID")}\n\nAnda bisa langsung menanyakan saldo, pesanan, atau riwayat top up Anda di sini.`, { quoted: m });
            } else {
              await sendWAMessage(sender, "Untuk menautkan akun ARYANOKOS Anda ke WhatsApp ini, silakan ketik:\ntautkan <email_anda>\n\nContoh: tautkan budi@gmail.com", { quoted: m });
            }
            continue;
          }

          const tautkanMatch = cleanText.match(/^(?:\/)?tautkan\s+(.+)$/i) || cleanText.match(/^(?:\/)?hubungkan\s+(.+)$/i);
          if (tautkanMatch) {
            let targetIdentifier = tautkanMatch[1].trim();
            targetIdentifier = targetIdentifier.replace(/[*_~]/g, "").trim();
            const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
            const emailMatch = targetIdentifier.match(emailRegex);
            if (emailMatch) {
              targetIdentifier = emailMatch[0];
            }
            targetIdentifier = targetIdentifier.toLowerCase();

            const db = await readDb();
            const foundUser = db.users.find(u =>
              u.email?.toLowerCase() === targetIdentifier ||
              u.name?.toLowerCase() === targetIdentifier
            );

            if (!foundUser) {
              await sendWAMessage(sender, "Maaf, akun dengan email atau username tersebut tidak ditemukan di database ARYANOKOS. Pastikan data yang Anda masukkan benar.", { quoted: m });
              continue;
            }

            if (alreadyLinkedUser && alreadyLinkedUser.id !== foundUser.id) {
              await sendWAMessage(sender, `Nomor WhatsApp ini sudah tertaut ke akun lain (${alreadyLinkedUser.email}). Untuk mengganti, putuskan tautan lama lebih dulu melalui website.`, { quoted: m });
              continue;
            }

            const otpCode = Math.floor(100000 + Math.random() * 900000).toString();

            pendingVerifications.set(senderNumberNormalized, {
              email: foundUser.email,
              userId: foundUser.id,
              code: otpCode,
              expiresAt: Date.now() + 10 * 60 * 1000
            });

            const nameToUse = foundUser.name || foundUser.email || "Pengguna";
            console.log(`[WA-BOT] Sending verification email to ${foundUser.email} for user ${nameToUse} with OTP: ${otpCode}`);
            const emailSent = await sendWhatsAppVerificationEmail(foundUser.email, nameToUse, otpCode, foundUser.language || "id");
            console.log(`[WA-BOT] SendGrid verification email status for ${foundUser.email}:`, emailSent ? "SUCCESS" : "FAILED");

            if (emailSent) {
              const sentMsg = await sendWAMessage(sender, `Kami telah mengirimkan kode verifikasi 6 digit ke email ${foundUser.email}.\n\nKode ini berlaku selama 10 menit. Silakan BALAS/REPLY pesan ini dengan memasukkan kode tersebut untuk melanjutkan penautan akun Anda.\n\n(Ketik batal untuk membatalkan)`, { quoted: m });
              if (sentMsg && typeof sentMsg === "object" && sentMsg.key?.id) {
                const pendingData = pendingVerifications.get(senderNumberNormalized);
                if (pendingData) {
                  pendingData.messageId = sentMsg.key.id;
                  pendingVerifications.set(senderNumberNormalized, pendingData);
                  console.log(`[WA-BOT] Stored messageId ${sentMsg.key.id} for pending verification of ${senderNumberNormalized}`);
                }
              }
            } else {
              pendingVerifications.delete(senderNumberNormalized);
              await sendWAMessage(sender, `Maaf, gagal mengirim email verifikasi ke ${foundUser.email}. Silakan periksa kembali konfigurasi email atau coba lagi nanti.`, { quoted: m });
            }
            continue;
          }

          try {
            await sock.readMessages([m.key]);
            await sock.presenceSubscribe(sender);
            await sock.sendPresenceUpdate("composing", sender);
          } catch (err) {
            console.warn("[WA-BOT] UI state updates failed:", err?.message || err);
          }

          let imageBuffer = null;
          let imageMime = null;
          if (hasImage) {
            try {
              console.log("[WA-BOT] Downloading image message...");
              imageBuffer = await downloadMedia(m.message.imageMessage, "image");
              imageMime = m.message.imageMessage.mimetype || "image/jpeg";
              console.log("[WA-BOT] Image downloaded successfully", { size: imageBuffer.length });
            } catch (err) {
              console.error("[WA-BOT] Failed to download image:", err.message);
            }
          }

          const aiReply = await getGroqResponse(text, imageBuffer, imageMime, senderNumberNormalized, pushName);
          console.log("[WA-BOT] Received Groq response", { responseLength: aiReply?.length || 0, responsePreview: aiReply?.slice(0, 50) });
          
          try {
            await sock.sendPresenceUpdate("paused", sender);
          } catch (err) {
          }

          console.log("[WA-BOT] Sending AI message to", senderNumber);
          const sendSuccess = await sendWAMessage(sender, aiReply, { 
            isAIMessage: true,
            quoted: m 
          });
          if (sendSuccess) {
            console.log(`[WA-BOT] Reply sent to ${senderNumber}`);
          } else {
            console.error(`[WA-BOT] Failed to send reply to ${senderNumber}`);
          }
        } catch (error) {
          console.error("[WA-BOT] Error processing message:", error?.message || error);
        }
      }

      if (connectionStatus === "synchronizing" && !isFullyReady) {
        markReady();
      }
    });

    return sock;
  } catch (error) {
    console.error("[WA-BOT] startWABot error:", error?.message || error);
    connectionStatus = "disconnected";
    isFullyReady = false;
    isSyncing = false;
    throw error;
  } finally {
    isConnecting = false;
    console.log("[WA-BOT] startWABot finished", { isConnecting: false });
  }
}

export async function logoutBot() {
  console.log("[WA-BOT] logoutBot called", { currentStatus: connectionStatus, botNumber });
  
  connectionStatus = "disconnected";
  qrDataUrl = null;
  pairingCode = null;
  botNumber = null;
  isFullyReady = false;
  isSyncing = false;
  retryCount = 0;

  if (sock) {
    try {
      await sock.logout?.();
    } catch {
    }
    closeSocket();
    sock = null;
  }

  try {
    fs.rmSync(SESSION_DIR, { recursive: true, force: true });
  } catch {
    return false;
  }

  return true;
}

function normalizeTarget(target) {
  const rawTarget = String(target || "").trim();
  if (rawTarget.endsWith("@s.whatsapp.net") || rawTarget.endsWith("@lid")) {
    return rawTarget;
  }

  let formattedTarget = rawTarget.replace(/\D/g, "");
  if (formattedTarget.startsWith("08")) {
    formattedTarget = `628${formattedTarget.slice(2)}`;
  } else if (formattedTarget.startsWith("8")) {
    formattedTarget = `628${formattedTarget.slice(1)}`;
  }

  if (!formattedTarget) {
    return "";
  }

  return `${formattedTarget}@s.whatsapp.net`;
}

function normalizePhonenumber(num) {
  const digits = String(num || "").replace(/\D/g, "");
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("08")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `628${digits.slice(1)}`;
  return digits;
}

async function getGroqResponse(userMessage, imageBuffer = null, imageMime = "image/jpeg", senderNumber = "", pushName = "") {
  console.log("[WA-BOT] getGroqResponse called", { 
    messageLength: userMessage?.length || 0, 
    hasImage: !!imageBuffer,
    imageMime,
    senderNumber,
    pushName
  });
  
  const apiKey = process.env.GROQ_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error("[WA-BOT] GROQ_API_KEY not configured!");
    return "Maaf, asisten AI sedang tidak tersedia saat ini.";
  }

  console.log("[WA-BOT] API Key found, proceeding with Groq request");
  
  try {
    const db = await readDbReadonly();
    const settings = getSiteSettingsFromDb(db);
    const groq = new Groq({ apiKey });

    const normalizedSender = normalizePhonenumber(senderNumber);
    let linkedUser = null;
    if (normalizedSender) {
      linkedUser = db.users.find(u => {
        if (!u.whatsapp) return false;
        return normalizePhonenumber(u.whatsapp) === normalizedSender;
      });
      console.log(`[WA-BOT] LinkedUser lookup: senderNormalized=${normalizedSender}, found=${linkedUser ? linkedUser.email : "none"}`);
    }

    let userContext = "";
    if (linkedUser) {
      const activePurchases = db.purchases
        .filter(p => p.userId === linkedUser.id && (p.status === "pending" || p.status === "waiting" || p.status === "processing"))
        .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
        .slice(0, 3);

      const userPurchases = db.purchases
        .filter(p => p.userId === linkedUser.id)
        .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
        .slice(0, 10);
      
      const purchaseListText = userPurchases.length > 0 
        ? userPurchases.map((p, idx) => {
            const statusEmoji = p.status === "completed" || p.status === "success" ? "selesai" : (p.status === "failed" ? "gagal" : "menunggu");
            const otp = p.smsCode || p.code || p.otpCode;
            return `${idx + 1}. ${p.serviceName || p.appName || "Nokos"} | Nomor: ${p.number || "-"} | Status: ${statusEmoji} | OTP: ${otp || "belum ada"} | Harga: Rp ${Number(p.price || 0).toLocaleString("id-ID")} | Waktu: ${p.createdAt ? new Date(p.createdAt).toLocaleString("id-ID") : "-"}`;
          }).join("\n")
        : "Belum ada transaksi.";

      const activePurchasesText = activePurchases.length > 0
        ? activePurchases.map((p, idx) => {
            const otp = p.smsCode || p.code || p.otpCode;
            return `${idx + 1}. ${p.serviceName || p.appName || "Nokos"} | Nomor: ${p.number || "-"} | OTP: ${otp || "belum ada"} | Harga: Rp ${Number(p.price || 0).toLocaleString("id-ID")}`;
          }).join("\n")
        : "Tidak ada pesanan aktif saat ini.";

      const userTopups = db.topups
        .filter(t => t.userId === linkedUser.id)
        .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
        .slice(0, 5);
        
      const topupListText = userTopups.length > 0
        ? userTopups.map((t, idx) => {
            const statusText = t.status === "completed" || t.status === "success" ? "berhasil" : "menunggu";
            return `${idx + 1}. Rp ${Number(t.amount || t.nominal || 0).toLocaleString("id-ID")} via ${t.method || t.paymentMethod || "-"} | Status: ${statusText} | Waktu: ${t.createdAt ? new Date(t.createdAt).toLocaleString("id-ID") : "-"}`;
          }).join("\n")
        : "Belum ada riwayat top up.";

      const totalSpent = db.purchases
        .filter(p => p.userId === linkedUser.id && (p.status === "completed" || p.status === "success"))
        .reduce((sum, p) => sum + Number(p.price || 0), 0);

      userContext = `
DATA AKUN PENGGUNA YANG SEDANG CHAT (GUNAKAN INI UNTUK MENJAWAB PERTANYAAN PRIBADI):
- Nama WhatsApp: ${pushName || "-"}
- Nama Akun ARYANOKOS: ${linkedUser.name}
- Email: ${linkedUser.email}
- Saldo Saat Ini: Rp ${Number(linkedUser.balance || 0).toLocaleString("id-ID")}
- Total Pembelian Berhasil: Rp ${totalSpent.toLocaleString("id-ID")}
- Peran: ${linkedUser.role || "User"}
- Bergabung Sejak: ${linkedUser.createdAt ? new Date(linkedUser.createdAt).toLocaleDateString("id-ID") : "-"}

PESANAN AKTIF/MENUNGGU OTP:
${activePurchasesText}

10 RIWAYAT TRANSAKSI TERAKHIR:
${purchaseListText}

5 RIWAYAT TOP UP TERAKHIR:
${topupListText}

PETUNJUK MENJAWAB PERTANYAAN DATA:
- Jika ditanya saldo, langsung sebutkan nominal dari data di atas.
- Jika ditanya pesanan, tampilkan dari data riwayat transaksi di atas.
- Jika ditanya OTP, cari dari kolom OTP di data transaksi.
- Jika ditanya riwayat top up, tampilkan dari data top up di atas.
- Selalu sapa pengguna dengan nama mereka secara alami.
- Format jawaban dengan rapi dan mudah dibaca di WhatsApp.
`;
    } else {
      userContext = `
STATUS PENGGUNA: Belum menautkan akun ARYANOKOS ke WhatsApp ini.
- Nama WhatsApp Pengirim: ${pushName || "tidak diketahui"}
Instruksi Menautkan Akun:
Jika pengguna ingin menautkan akun mereka agar bisa cek saldo atau pesanan lewat WhatsApp, beri tahu mereka untuk mengirim pesan dengan format: tautkan <email_kamu>
Contoh: tautkan budi@gmail.com
Sapa pengguna dengan nama WhatsApp mereka jika tersedia.
`;
    }
    
    let modelName = settings.aiAssistantModel || "qwen/qwen3-32b";
    if (!modelName || modelName.startsWith("gemini-")) {
      modelName = "qwen/qwen3-32b";
    }
    if (imageBuffer) {
      modelName = "llama-3.1-8b-instant";
    }

    const baseSystemInstruction = settings.aiAssistantPrompt || "Kamu adalah asisten virtual bernama wa bot. Jawab dengan ramah dan informatif.";

    const siteUrl = getConfiguredSiteUrl();
    const siteName = settings.siteName || "ARYANOKOS";
    const webContext = `
INFORMASI DETAIL PLATFORM ${siteName}:
- Website Utama: ${siteUrl}
- Layanan Utama: Penyedia nomor virtual (Nokos) untuk menerima SMS OTP secara otomatis.
- Aplikasi Populer yang Didukung:
  * WhatsApp (WA), Telegram, Google/Gmail.
  * TikTok, Instagram, Facebook, Twitter/X.
  * Shopee, Tokopedia, Gojek, Grab, Dana.
  * Dan ratusan aplikasi lainnya.
- Daftar Server: Tersedia Server 1 hingga Server 7. Jika satu server bermasalah atau stok habis, silakan coba server lainnya.

ALUR PEMBELIAN NOMOR:
1. Akses ${siteUrl}/login dan masuk ke akun Anda.
2. Pastikan saldo mencukupi. Jika belum ada saldo, silakan Top Up terlebih dahulu.
3. Di Dashboard, pilih menu Order.
4. Pilih salah satu Server (misal: Server 1).
5. Pilih Negara (misal: Indonesia) dan Aplikasi (misal: WhatsApp).
6. Klik tombol Beli. Nomor akan muncul.
7. Masukkan nomor tersebut ke aplikasi tujuan.
8. Tunggu kode OTP muncul di dashboard ${siteName}.

ALUR TOP UP SALDO:
1. Buka menu Top Up di ${siteUrl}/dashboard.
2. Pilih Metode Pembayaran:
   * QRIS (Otomatis & Tercepat): Scan menggunakan DANA, OVO, GoPay, LinkAja, atau ShopeePay.
   * Virtual Account (VA): BNI, BRI, Permata, CIMB Niaga.
3. Masukkan jumlah saldo yang ingin diisi (Nominal).
4. Klik Top Up Sekarang dan selesaikan pembayaran sesuai instruksi yang muncul.
5. Saldo akan bertambah secara otomatis dalam beberapa menit.

TANYA JAWAB (FAQ):
- Bagaimana jika OTP tidak masuk? Jangan khawatir, sistem kami memiliki GARANSI. Jika waktu habis and OTP belum masuk, saldo Anda akan kembali otomatis (Refund).
- Berapa lama nomor aktif? Nomor aktif selama sekitar 10-20 menit untuk menerima kode OTP.
- Apakah nomor bisa dipakai selamanya? Tidak, ini adalah nomor virtual sekali pakai (Disposable) khusus untuk verifikasi pendaftaran akun baru.
- Jika ada kendala? Hubungi Admin melalui menu Bantuan di website atau melalui grup Telegram resmi kami.
`.trim();

    const systemInstruction = [
      baseSystemInstruction,
      `Jangan gunakan tanda petik/kutip (seperti ', ", \`, \u201c, \u201d) maupun tanda bintang/bold markdown (seperti *) dalam jawaban.`,
      `Gunakan emoji yang relevan dan natural di setiap respon agar percakapan terasa lebih hangat dan hidup. Contoh panduan emoji:\n- Salam/sapaan: 👋 😊\n- Saldo/uang: 💰 💳\n- Pesanan/transaksi: 📦 🛒\n- OTP/kode: 🔑 📱\n- Sukses/selesai: ✅ 🎉\n- Gagal/error: ❌ ⚠️\n- Informasi: ℹ️ 📋\n- Top up: 💸 ⬆️\n- Nomor virtual: 📞 🌐\n- Tunggu/proses: ⏳ 🔄\nGunakan emoji secukupnya, jangan berlebihan. Emoji TIDAK boleh dihapus dari jawaban.`,
      `Jika pengguna bertanya tentang data pribadi mereka (saldo, pesanan, OTP, top up, transaksi), WAJIB jawab berdasarkan data yang tersedia di context ini. Jangan bilang tidak tahu jika datanya tersedia.`,
      `Selalu gunakan nama pengguna secara alami dalam percakapan untuk kesan personal.`,
      `Format pesan agar mudah dibaca di WhatsApp: gunakan baris baru untuk memisahkan item, gunakan strip (-) atau angka untuk list.`,
      webContext,
      userContext
    ].join("\n\n");

    console.log("[WA-BOT] Groq config prepared", { modelName });

    const messages = [
      { role: "system", content: systemInstruction }
    ];

    if (imageBuffer) {
      messages.push({
        role: "user",
        content: [
          {
            type: "text",
            text: userMessage || "Apa yang ada di foto ini?"
          },
          {
            type: "image_url",
            image_url: {
              url: `data:${imageMime};base64,${imageBuffer.toString("base64")}`
            }
          }
        ]
      });
    } else {
      messages.push({
        role: "user",
        content: userMessage || ""
      });
    }

    console.log("[WA-BOT] Calling Groq API...");
    const chatCompletion = await groq.chat.completions.create({
      messages,
      model: modelName,
      temperature: 0.6,
      max_completion_tokens: 4096,
      top_p: 0.95,
      stream: true,
      reasoning_effort: "default",
      stop: null
    });

    let reply = "";
    for await (const chunk of chatCompletion) {
      reply += chunk.choices[0]?.delta?.content || "";
    }

    console.log("[WA-BOT] Groq API response received");
    
    reply = reply.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<think>[\s\S]*/gi, "").trim();
    
    let prevReply;
    do {
      prevReply = reply;
      reply = reply.trim();
      
      if (reply.startsWith("```") && reply.endsWith("```")) {
        reply = reply.replace(/^```[a-z]*\n?|```$/gi, "").trim();
      }
      
      if (
        (reply.startsWith('"') && reply.endsWith('"')) ||
        (reply.startsWith("'") && reply.endsWith("'")) ||
        (reply.startsWith("`") && reply.endsWith("`")) ||
        (reply.startsWith("“") && reply.endsWith("”")) ||
        (reply.startsWith("‘") && reply.endsWith("’"))
      ) {
        reply = reply.slice(1, -1).trim();
      }
    } while (reply !== prevReply);

    reply = reply.replace(/['"`“’‘”\*]/g, "");

    console.log("[WA-BOT] Returning cleaned reply", { replyLength: reply.length });
    return reply;
  } catch (error) {
    console.error("[WA-BOT] Groq Error:", error?.message || error);
    return "Maaf, saya sedang mengalami gangguan teknis. Silakan coba lagi nanti.";
  }
}

export async function sendWAMessage(target, message, options = {}) {
  if (options && options.quoted) {
    try {
      for (const key in options.quoted) {
        if (options.quoted[key] === undefined) {
          delete options.quoted[key];
        }
      }
    } catch (e) {
    }
  }
  
  console.log("[WA-BOT] sendWAMessage called", { target, messageLength: String(message || "").length, options });
  
  const retries = Math.max(1, Math.floor(Number(options.retries) || 3));
  const isAIMessage = options.isAIMessage !== false;
  const formattedTarget = normalizeTarget(target);
  const text = String(message || "").trim();
  
  console.log("[WA-BOT] Message normalized", { formattedTarget, textLength: text.length, isAIMessage, retries, socketStatus: connectionStatus, isFullyReady });

  if (!formattedTarget || !text) {
    console.error("[WA-BOT] Message rejected - missing target or text", { formattedTarget, textLength: text.length });
    return false;
  }

  if (!sock || connectionStatus === "disconnected") {
    console.error("[WA-BOT] Cannot send - socket not connected", { hasSock: !!sock, connectionStatus });
    return false;
  }

  console.log("[WA-BOT] Socket ready, starting retry loop", { retries });

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      console.log(`[WA-BOT] Send attempt ${attempt}/${retries}`, { formattedTarget });
      isSending = true;
      let verifiedTarget = formattedTarget;

      try {
        if (formattedTarget.endsWith("@lid")) {
          console.log("[WA-BOT] Skipping verification for @lid JID");
        } else {
          console.log("[WA-BOT] Verifying WhatsApp contact...");
          const recipient = await sock.onWhatsApp(formattedTarget);
          if (recipient?.[0]?.exists && recipient[0].jid) {
            verifiedTarget = recipient[0].jid;
            console.log("[WA-BOT] Contact verified");
          } else {
            console.warn("[WA-BOT] Contact verification returned no results, will try direct send");
          }
        }
      } catch (err) {
        console.warn("[WA-BOT] Contact verification error, trying direct send:", err?.message || err);
      }

      const payload = {
        text
      };

      if (isAIMessage || options.quoted) {
        payload.contextInfo = {
          forwardingScore: 0,
          isForwarded: false,
          conversionSource: "integration",
          conversionData: {
            source: "integration",
            sourceId: "wa-bot",
            sourceUrl: "",
            sourceTimestampMs: String(Date.now())
          }
        };
      }

      console.log("[WA-BOT] Sending message payload...");
      const result = await sock.sendMessage(verifiedTarget, payload, { quoted: options.quoted });

      console.log("[WA-BOT] Message sent successfully", { result: !!result });
      return result;
    } catch (error) {
      console.error(`[WA-BOT] Send attempt ${attempt} failed:`, error?.message || error);
      if (attempt >= retries) {
        console.error("[WA-BOT] All retry attempts exhausted");
        return false;
      }
      console.log(`[WA-BOT] Retrying in 1.5 seconds...`);
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    } finally {
      isSending = false;
    }
  }

  console.error("[WA-BOT] All send attempts failed");
  return false;
}

export function getStatus() {
  const status = {
    status: connectionStatus,
    botNumber,
    qrDataUrl,
    pairingCode,
    isConnecting,
    isFullyReady,
    isSyncing,
    isSending
  };
  console.log("[WA-BOT] Status requested:", { status: connectionStatus, isFullyReady, isSyncing, hasPairingCode: !!pairingCode });
  return status;
}

export const sendAIMessage = (target, message, retries = 3) =>
  sendWAMessage(target, message, { isAIMessage: true, retries });

export const sendNormalMessage = (target, message, retries = 3) =>
  sendWAMessage(target, message, { isAIMessage: false, retries });

export const sendOtpMessage = (target, message, otp, retries = 3) =>
  sendWAMessage(target, message, { isAIMessage: false, retries, otp });
