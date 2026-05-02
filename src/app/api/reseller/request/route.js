import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { generateId } from "@/lib/security";
import { toAbsolutePublicSiteUrl } from "@/lib/site-url";
import {
  getLatestUserResellerRequest,
  getUserApiKeys,
  hasResellerRole,
  isSuspendedUser,
  sanitizeApiKeyRecord,
  sanitizeResellerRequest
} from "@/lib/reseller";

function toPositiveInteger(value) {
  const amount = Math.floor(Number(value));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function text(value) {
  return String(value || "").trim();
}

function buildApiDocs() {
  const apiBase = toAbsolutePublicSiteUrl("/api/reseller/v1").replace(/\/+$/, "");

  return {
    baseUrl: apiBase,
    endpoints: [
      { method: "GET", path: "/api/reseller/v1/servers", description: "Daftar server nokos yang aktif." },
      {
        method: "GET",
        path: "/api/reseller/v1/services?serverId=1&countryId=6",
        description: "Daftar layanan nokos per server."
      },
      {
        method: "GET",
        path: "/api/reseller/v1/countries?serverId=1&serviceId=tg",
        description: "Daftar negara berdasarkan layanan."
      },
      {
        method: "GET",
        path: "/api/reseller/v1/providers?serverId=1&countryId=6",
        description: "Daftar operator/provider."
      },
      {
        method: "GET",
        path: "/api/reseller/v1/virtual-numbers",
        description: "Daftar virtual number aktif dari database."
      },
      { method: "GET", path: "/api/reseller/v1/balance", description: "Cek saldo user reseller (IDR)." }
    ],
    authHeader: {
      name: "x-api-key",
      format: "x-api-key: <YOUR_API_KEY>"
    }
  };
}

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const db = await readDb();
  const userRecord = Array.isArray(db.users) ? db.users.find((item) => item.id === currentUser.id) : null;
  if (!userRecord) {
    return NextResponse.json({ message: "User tidak ditemukan." }, { status: 404 });
  }

  const latestRequest = getLatestUserResellerRequest(db, currentUser.id);
  const apiKeys = getUserApiKeys(db, currentUser.id).map((item) => sanitizeApiKeyRecord(item));
  const resellerActive = hasResellerRole(userRecord);
  const pendingRequest = latestRequest && latestRequest.status === "pending";

  return NextResponse.json({
    role: String(userRecord.role || "user"),
    resellerActive,
    canApply: !resellerActive && !pendingRequest && !isSuspendedUser(userRecord),
    request: latestRequest ? sanitizeResellerRequest(latestRequest) : null,
    apiKeys,
    apiDocs: buildApiDocs()
  });
}

export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const fullName = text(payload?.fullName) || text(currentUser.name);
  const businessName = text(payload?.businessName);
  const contact = text(payload?.contact);
  const reason = text(payload?.reason);
  const useCase = text(payload?.useCase);
  const monthlyOrders = toPositiveInteger(payload?.monthlyOrders);

  if (fullName.length < 3) {
    return NextResponse.json({ message: "Nama pemohon minimal 3 karakter." }, { status: 400 });
  }
  if (businessName.length < 3) {
    return NextResponse.json({ message: "Nama bisnis wajib diisi minimal 3 karakter." }, { status: 400 });
  }
  if (contact.length < 3) {
    return NextResponse.json({ message: "Kontak aktif wajib diisi." }, { status: 400 });
  }
  if (reason.length < 20) {
    return NextResponse.json({ message: "Alasan upgrade reseller minimal 20 karakter." }, { status: 400 });
  }
  if (useCase.length < 10) {
    return NextResponse.json({ message: "Jelaskan kebutuhan API minimal 10 karakter." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const userRecord = Array.isArray(db.users) ? db.users.find((item) => item.id === currentUser.id) : null;
    if (!userRecord) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    if (isSuspendedUser(userRecord)) {
      return { error: "Akun sedang disuspend, tidak bisa mengajukan reseller.", status: 403 };
    }

    if (hasResellerRole(userRecord)) {
      return { error: "Akun kamu sudah punya akses reseller.", status: 400 };
    }

    const requests = Array.isArray(db.resellerRequests) ? db.resellerRequests : [];
    const hasPending = requests.some(
      (item) =>
        String(item?.userId || "") === currentUser.id &&
        String(item?.status || "").toLowerCase() === "pending"
    );

    if (hasPending) {
      return { error: "Pengajuan reseller masih diproses admin.", status: 409 };
    }

    const now = new Date().toISOString();
    const createdRequest = {
      id: generateId("rreq"),
      userId: currentUser.id,
      fullName,
      businessName,
      contact,
      reason,
      useCase,
      monthlyOrders,
      status: "pending",
      reviewNote: "",
      reviewedBy: "",
      reviewedAt: "",
      createdAt: now,
      updatedAt: now
    };

    if (!Array.isArray(db.resellerRequests)) {
      db.resellerRequests = [];
    }
    db.resellerRequests.push(createdRequest);

    return {
      request: createdRequest
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json(
    {
      message: "Pengajuan reseller berhasil dikirim. Tunggu persetujuan admin.",
      request: sanitizeResellerRequest(result.request)
    },
    { status: 201 }
  );
}
