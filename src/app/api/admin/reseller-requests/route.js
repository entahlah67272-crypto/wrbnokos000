import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import {
  normalizeResellerRequest,
  sanitizeResellerRequest
} from "@/lib/reseller";

function text(value) {
  return String(value || "").trim();
}

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

function mapRequestWithUser(request, user) {
  return {
    ...sanitizeResellerRequest(request),
    user: user
      ? {
          id: user.id,
          name: text(user.name) || "User",
          email: text(user.email),
          role: text(user.role) || "user",
          status: text(user.status) || "active"
        }
      : null
  };
}

function sortRequests(list) {
  const statusRank = {
    pending: 0,
    approved: 1,
    rejected: 2
  };

  return [...list].sort((left, right) => {
    const leftRank = statusRank[left.status] ?? 9;
    const rightRank = statusRank[right.status] ?? 9;
    if (leftRank !== rightRank) {
      return leftRank - rightRank;
    }

    return (new Date(right.createdAt).getTime() || 0) - (new Date(left.createdAt).getTime() || 0);
  });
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
  const usersById = new Map((Array.isArray(db.users) ? db.users : []).map((user) => [String(user.id), user]));
  const requests = sortRequests(
    (Array.isArray(db.resellerRequests) ? db.resellerRequests : []).map((item) => normalizeResellerRequest(item))
  ).map((request) => mapRequestWithUser(request, usersById.get(request.userId)));

  return NextResponse.json({
    requests,
    pendingCount: requests.filter((item) => item.status === "pending").length
  });
}

export async function PATCH(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const requestId = text(payload?.requestId);
  const action = text(payload?.action).toLowerCase();
  const reviewNote = text(payload?.reviewNote);

  if (!requestId) {
    return NextResponse.json({ message: "ID pengajuan wajib diisi." }, { status: 400 });
  }

  if (action !== "approve" && action !== "reject") {
    return NextResponse.json({ message: "Aksi harus approve atau reject." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const targetRequest = (Array.isArray(db.resellerRequests) ? db.resellerRequests : []).find(
      (item) => String(item?.id || "") === requestId
    );
    if (!targetRequest) {
      return { error: "Pengajuan reseller tidak ditemukan.", status: 404 };
    }

    const normalizedRequest = normalizeResellerRequest(targetRequest);
    if (normalizedRequest.status !== "pending") {
      return { error: "Pengajuan ini sudah diproses sebelumnya.", status: 400 };
    }

    const targetUser = (Array.isArray(db.users) ? db.users : []).find(
      (item) => String(item?.id || "") === normalizedRequest.userId
    );
    if (!targetUser) {
      return { error: "User pemohon tidak ditemukan.", status: 404 };
    }

    const now = new Date().toISOString();
    targetRequest.status = action === "approve" ? "approved" : "rejected";
    targetRequest.reviewedBy = currentUser.id;
    targetRequest.reviewedAt = now;
    targetRequest.reviewNote = reviewNote;
    targetRequest.updatedAt = now;

    if (action === "approve") {
      targetUser.role = "reseller";
      targetUser.updatedAt = now;
    }

    return {
      request: normalizeResellerRequest(targetRequest),
      user: targetUser
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json({
    message: action === "approve" ? "Pengajuan reseller disetujui." : "Pengajuan reseller ditolak.",
    request: mapRequestWithUser(result.request, result.user)
  });
}
