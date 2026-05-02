import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import {
  getUserApiRequestLogs,
  hasResellerRole,
  isSuspendedUser,
  sanitizeApiRequestLog
} from "@/lib/reseller";

function text(value) {
  return String(value || "").trim();
}

export async function GET(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const db = await readDb();
  const userRecord = Array.isArray(db.users) ? db.users.find((item) => item.id === currentUser.id) : null;
  if (!userRecord) {
    return NextResponse.json({ message: "User tidak ditemukan." }, { status: 404 });
  }

  if (!hasResellerRole(userRecord) || isSuspendedUser(userRecord)) {
    return NextResponse.json({ message: "Akses reseller dibutuhkan." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const keyId = text(searchParams.get("keyId"));
  const limit = Math.floor(Number(searchParams.get("limit")) || 200);

  const logs = getUserApiRequestLogs(db, userRecord.id, limit)
    .filter((item) => !keyId || item.apiKeyId === keyId)
    .map((item) => sanitizeApiRequestLog(item));

  return NextResponse.json({
    logs
  });
}
