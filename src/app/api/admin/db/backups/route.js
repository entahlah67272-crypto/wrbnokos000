import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { resolveDataPath } from "@/lib/runtime-paths";

const DATA_DIR = resolveDataPath();
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const DB_FILE = "db.json";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

async function getBackupFiles() {
  const files = [];

  // Scan data/ directory for .bak files
  try {
    const dataFiles = await fs.readdir(DATA_DIR, { withFileTypes: true });
    for (const file of dataFiles) {
      if (file.isFile() && (file.name.endsWith(".bak") || file.name.includes(".corrupt."))) {
        const stats = await fs.stat(path.join(DATA_DIR, file.name));
        files.push({
          name: file.name,
          path: DATA_DIR,
          size: stats.size,
          modifiedAt: stats.mtime.toISOString(),
          type: "auto"
        });
      }
    }
  } catch (err) {
    console.error("[BACKUP] Gagal scan data dir:", err);
  }

  // Scan data/backups/ directory for .json files
  try {
    const backupFiles = await fs.readdir(BACKUP_DIR, { withFileTypes: true });
    for (const file of backupFiles) {
      if (file.isFile() && file.name.endsWith(".json")) {
        const stats = await fs.stat(path.join(BACKUP_DIR, file.name));
        files.push({
          name: file.name,
          path: BACKUP_DIR,
          size: stats.size,
          modifiedAt: stats.mtime.toISOString(),
          type: "manual"
        });
      }
    }
  } catch (err) {
    // Dir might not exist yet
  }

  return files.sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
}

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  try {
    const backups = await Promise.race([
      getBackupFiles(),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error("Backups list timeout")), 10_000)
      )
    ]);
    return NextResponse.json({ backups });
  } catch (error) {
    console.error("[BACKUP-GET] Error:", error?.message);
    return NextResponse.json({ message: "Gagal memuat daftar backup.", backups: [] }, { status: 200 });
  }
}

export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  try {
    const { filename } = await request.json();
    if (!filename) {
      return NextResponse.json({ message: "Nama file tidak valid." }, { status: 400 });
    }

    const backups = await getBackupFiles();
    const target = backups.find(b => b.name === filename);

    if (!target) {
      return NextResponse.json({ message: "File backup tidak ditemukan." }, { status: 404 });
    }

    const sourcePath = path.join(target.path, target.name);
    const dbPath = path.join(DATA_DIR, DB_FILE);
    const tempPath = `${dbPath}.restore.${Date.now()}.tmp`;

    // 0. Ensure data directory exists
    await fs.mkdir(DATA_DIR, { recursive: true });

    // 1. Copy backup to a temp file
    const content = await fs.readFile(sourcePath);
    
    // Verify JSON integrity before restoring
    try {
      JSON.parse(content.toString("utf8"));
    } catch {
      return NextResponse.json({ message: "File backup korup atau bukan JSON yang valid." }, { status: 400 });
    }

    await fs.writeFile(tempPath, content);
    
    // 2. Rename temp file to db.json (atomic)
    await fs.rename(tempPath, dbPath);

    // 3. Trigger normalize and seed logic with timeout
    try {
      await Promise.race([
        readDb(),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error("Database restore verification timeout")), 10_000)
        )
      ]);
    } catch (error) {
      console.warn("[DB] Restore verification timeout or error (continuing anyway):", error?.message);
    }

    console.log(`[DB] Restore berhasil menggunakan file: ${filename}`);

    return NextResponse.json({ 
      message: "Database berhasil di-restore dari backup.",
      filename
    });
  } catch (error) {
    console.error("[DB] Restore error:", error?.message);
    return NextResponse.json({ message: "Gagal melakukan restore database." }, { status: 500 });
  }
}
