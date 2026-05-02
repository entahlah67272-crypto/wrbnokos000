import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import {
  createApiKeyForUser,
  getUserApiKeys,
  hasResellerRole,
  isSuspendedUser,
  normalizeIpWhitelist,
  sanitizeApiKeyRecord
} from "@/lib/reseller";

function text(value) {
  return String(value || "").trim();
}

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses reseller dibutuhkan." }, { status: 403 });
}

async function resolveEligibleUser() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return { error: NextResponse.json({ message: "Belum login." }, { status: 401 }) };
  }

  const db = await readDb();
  const userRecord = Array.isArray(db.users) ? db.users.find((item) => item.id === currentUser.id) : null;
  if (!userRecord) {
    return { error: NextResponse.json({ message: "User tidak ditemukan." }, { status: 404 }) };
  }

  if (!hasResellerRole(userRecord) || isSuspendedUser(userRecord)) {
    return { error: forbiddenResponse() };
  }

  return { userRecord };
}

export async function GET() {
  const eligibility = await resolveEligibleUser();
  if (eligibility.error) {
    return eligibility.error;
  }

  const db = await readDb();
  const apiKeys = getUserApiKeys(db, eligibility.userRecord.id).map((item) => sanitizeApiKeyRecord(item));

  return NextResponse.json({
    apiKeys
  });
}

export async function POST(request) {
  const eligibility = await resolveEligibleUser();
  if (eligibility.error) {
    return eligibility.error;
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const label = text(payload?.label);
  const result = await updateDb((db) => {
    const userRecord = Array.isArray(db.users) ? db.users.find((item) => item.id === eligibility.userRecord.id) : null;
    if (!userRecord) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    if (!hasResellerRole(userRecord) || isSuspendedUser(userRecord)) {
      return { error: "Akses reseller dibutuhkan.", status: 403 };
    }

    const now = new Date().toISOString();
    if (!Array.isArray(db.apiKeys)) {
      db.apiKeys = [];
    }

    for (const key of db.apiKeys) {
      if (String(key?.userId || "") === userRecord.id && String(key?.status || "").toLowerCase() === "active") {
        key.status = "revoked";
        key.revokedAt = now;
      }
    }

    const { rawKey, record } = createApiKeyForUser(userRecord.id, label);
    db.apiKeys.push(record);

    return {
      apiKey: rawKey,
      key: record
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json(
    {
      message: "API key berhasil dibuat. Simpan key ini karena hanya tampil sekali.",
      apiKey: result.apiKey,
      key: sanitizeApiKeyRecord(result.key)
    },
    { status: 201 }
  );
}

export async function DELETE(request) {
  const eligibility = await resolveEligibleUser();
  if (eligibility.error) {
    return eligibility.error;
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    payload = {};
  }

  const keyId = text(payload?.keyId);
  const result = await updateDb((db) => {
    if (!Array.isArray(db.apiKeys)) {
      db.apiKeys = [];
    }

    let affected = 0;
    const now = new Date().toISOString();
    for (const key of db.apiKeys) {
      if (String(key?.userId || "") !== eligibility.userRecord.id) {
        continue;
      }

      if (String(key?.status || "").toLowerCase() !== "active") {
        continue;
      }

      if (keyId && String(key?.id || "") !== keyId) {
        continue;
      }

      key.status = "revoked";
      key.revokedAt = now;
      affected += 1;
    }

    return { affected };
  });

  if (!result.affected) {
    return NextResponse.json({ message: "API key aktif tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({
    message: "API key berhasil dinonaktifkan."
  });
}

export async function PATCH(request) {
  const eligibility = await resolveEligibleUser();
  if (eligibility.error) {
    return eligibility.error;
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const keyId = text(payload?.keyId);
  if (!keyId) {
    return NextResponse.json({ message: "ID API key wajib diisi." }, { status: 400 });
  }

  const allowedIps = normalizeIpWhitelist(payload?.allowedIps);
  const result = await updateDb((db) => {
    const keyRecord = Array.isArray(db.apiKeys)
      ? db.apiKeys.find(
          (item) =>
            String(item?.id || "") === keyId &&
            String(item?.userId || "") === eligibility.userRecord.id &&
            String(item?.status || "").toLowerCase() === "active"
        )
      : null;

    if (!keyRecord) {
      return { error: "API key aktif tidak ditemukan.", status: 404 };
    }

    keyRecord.allowedIps = allowedIps;
    keyRecord.updatedAt = new Date().toISOString();
    return { key: keyRecord };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json({
    message: "Whitelist IP berhasil diperbarui.",
    key: sanitizeApiKeyRecord(result.key)
  });
}
