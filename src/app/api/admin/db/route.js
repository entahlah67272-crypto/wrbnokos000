import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { createDbJsonZipBuffer, extractDbJsonFromZipBuffer } from "@/lib/db-archive";
import { normalizeSiteSettings } from "@/lib/site-settings";
import { resolveDataPath } from "@/lib/runtime-paths";

const DB_FILE_PATH = resolveDataPath("db.json");
const DB_BACKUP_DIR = resolveDataPath("backups");
const MAX_IMPORT_FILE_SIZE = 20 * 1024 * 1024; // 20MB

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

function timestampForFileName(dateValue = new Date()) {
  const date = dateValue instanceof Date ? dateValue : new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeImportedDb(parsed) {
  const data = parsed && typeof parsed === "object" ? parsed : {};
  return {
    users: ensureArray(data.users),
    sessions: ensureArray(data.sessions),
    virtualNumbers: ensureArray(data.virtualNumbers),
    purchases: ensureArray(data.purchases),
    topups: ensureArray(data.topups),
    loginHistory: ensureArray(data.loginHistory),
    pageViews: ensureArray(data.pageViews),
    popup: data.popup && typeof data.popup === "object" ? data.popup : null,
    siteSettings: normalizeSiteSettings(data.siteSettings)
  };
}

function looksLikeZipUpload(file) {
  const type = String(file?.type || "").toLowerCase();
  const name = String(file?.name || "").toLowerCase();
  return (
    name.endsWith(".zip") ||
    type.includes("zip") ||
    type === "application/x-zip-compressed" ||
    type === "multipart/x-zip"
  );
}

function looksLikeJsonUpload(file) {
  const type = String(file?.type || "").toLowerCase();
  const name = String(file?.name || "").toLowerCase();
  return name.endsWith(".json") || type.includes("json") || type === "text/plain";
}

async function parseImportedDbFromFile(file) {
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function") {
    throw new Error("File import database tidak valid.");
  }

  const fileSize = Number(file.size) || 0;
  if (fileSize <= 0) {
    throw new Error("File import tidak boleh kosong.");
  }

  if (fileSize > MAX_IMPORT_FILE_SIZE) {
    throw new Error("Ukuran file import melebihi batas 20MB.");
  }

  let jsonText = "";
  if (looksLikeZipUpload(file)) {
    const zipBuffer = Buffer.from(await file.arrayBuffer());
    const dbJsonBuffer = extractDbJsonFromZipBuffer(zipBuffer);
    jsonText = dbJsonBuffer.toString("utf8");
  } else if (looksLikeJsonUpload(file)) {
    jsonText = await file.text();
  } else {
    throw new Error("Format file tidak didukung. Gunakan file .json atau .zip.");
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Isi file database bukan JSON yang valid.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Struktur database tidak valid.");
  }

  return normalizeImportedDb(parsed);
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
  
  // SECURITY: Strip ALL sensitive data before export.
  // Exported backups must never contain data that could allow account takeover.
  const sanitizedDb = {
    ...db,
    // Strip password hashes from all users
    users: (db.users || []).map(user => {
      const { passwordHash, passwordSalt, ...safeUser } = user;
      return safeUser;
    }),
    // Strip live session tokens — these would allow impersonation if leaked
    sessions: [],
    // Strip all one-time tokens — these would allow account takeover if leaked
    passwordResetTokens: [],
    accountVerificationTokens: [],
    otpSessions: [],
    webauthnPendingChallenges: [],
    // Strip Telegram session data — sensitive auth state
    telegramOtpSessions: [],
    telegramLoginSessions: [],
  };

  const dbJsonBuffer = Buffer.from(`${JSON.stringify(sanitizedDb, null, 2)}\n`, "utf8");
  const zipBuffer = createDbJsonZipBuffer(dbJsonBuffer, {
    fileName: "db.json",
    modifiedAt: new Date()
  });

  const fileName = `db-backup-${timestampForFileName()}.zip`;

  return new NextResponse(zipBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store"
    }
  });
}

export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ message: "Form import database tidak valid." }, { status: 400 });
  }

  const uploadFile = formData.get("file");
  let importedDb;
  try {
    importedDb = await parseImportedDbFromFile(uploadFile);
  } catch (error) {
    return NextResponse.json({ message: error?.message || "File import tidak valid." }, { status: 400 });
  }

  let existingDbRaw = "";
  try {
    existingDbRaw = await fs.readFile(DB_FILE_PATH, "utf8");
  } catch {
    existingDbRaw = "";
  }

  const backupFileName = `db-backup-before-import-${timestampForFileName()}.json`;
  if (existingDbRaw) {
    await fs.mkdir(DB_BACKUP_DIR, { recursive: true });
    await fs.writeFile(path.join(DB_BACKUP_DIR, backupFileName), existingDbRaw, "utf8");
  }

  await fs.mkdir(path.dirname(DB_FILE_PATH), { recursive: true });
  await fs.writeFile(DB_FILE_PATH, JSON.stringify(importedDb, null, 2), "utf8");

  // Trigger normalisasi bawaan saat db dibaca lagi.
  await readDb();

  return NextResponse.json({
    message: "Import database berhasil. Data lama sudah diganti dengan file baru.",
    backupFile: existingDbRaw ? backupFileName : null
  });
}
