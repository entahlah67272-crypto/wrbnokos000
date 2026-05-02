import { NextResponse } from "next/server";
import { getCurrentUser, sanitizeUser } from "@/lib/auth";
import { updateDb } from "@/lib/db";

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

function normalizeUserStatus(value) {
  return String(value || "").toLowerCase() === "suspended" ? "suspended" : "active";
}

function countActiveAdmins(users) {
  return users.filter((user) => user.role === "admin" && normalizeUserStatus(user.status) === "active").length;
}

export async function PATCH(request, { params: paramsPromise }) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  const params = await paramsPromise;
  const userId = params?.id;
  if (!userId || String(userId).trim() === "") {
    return NextResponse.json({ message: "User id tidak valid." }, { status: 400 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const nextRole = payload?.role === "admin" ? "admin" : payload?.role === "user" ? "user" : null;
  const nextStatus = ["active", "suspended"].includes(String(payload?.status || "").toLowerCase())
    ? String(payload.status).toLowerCase()
    : null;
  const nextBalance = payload?.balance !== undefined ? Math.max(0, Math.floor(Number(payload.balance) || 0)) : null;

  if (nextRole === null && nextStatus === null && nextBalance === null) {
    return NextResponse.json({ message: "Tidak ada perubahan yang dikirim." }, { status: 400 });
  }

  let result;
  try {
    // Wrap updateDb with timeout protection (35s to be safe, since internal timeout is 30s)
    result = await Promise.race([
      updateDb((db) => {
        const target = db.users.find((item) => item.id === userId);
        if (!target) {
          return { error: "User tidak ditemukan.", status: 404 };
        }

        if (target.id === currentUser.id && ((nextRole && nextRole !== target.role) || (nextStatus && nextStatus !== normalizeUserStatus(target.status)))) {
          return { error: "Admin tidak bisa mengubah role atau status akunnya sendiri.", status: 400 };
        }

        const role = nextRole || target.role;
        const status = nextStatus || normalizeUserStatus(target.status);
        const activeAdminsAfter = db.users.reduce((count, user) => {
          if (user.id === target.id) {
            return count + (role === "admin" && status === "active" ? 1 : 0);
          }

          return count + (user.role === "admin" && normalizeUserStatus(user.status) === "active" ? 1 : 0);
        }, 0);

        if (activeAdminsAfter <= 0) {
          return { error: "Minimal harus ada satu admin aktif.", status: 400 };
        }

        target.role = role;
        target.status = status;
        
        if (nextBalance !== null) {
          target.balance = nextBalance;
          target.updatedAt = new Date().toISOString();
        }
        target.suspendedAt = status === "suspended" ? new Date().toISOString() : null;
        
        // Store suspension reason when suspending
        if (status === "suspended" && payload?.reason) {
          target.suspensionReason = String(payload.reason).trim();
        } else if (status === "active") {
          // Clear suspension reason when reactivating
          target.suspensionReason = null;
        }

        if (status === "suspended") {
          db.sessions = db.sessions.filter((session) => session.userId !== target.id);
        }

        return { user: sanitizeUser(target) };
      }),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error("PATCH user timeout")), 35_000)
      )
    ]);
  } catch (error) {
    console.error(`[API] PATCH /admin/users/[id] error:`, error?.message);
    return NextResponse.json(
      { message: "Gagal memperbarui user, silakan coba lagi." },
      { status: 500 }
    );
  }

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json({
    message: "User berhasil diperbarui.",
    user: result.user
  });
}

export async function DELETE(_request, { params: paramsPromise }) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  const params = await paramsPromise;
  const userId = params?.id;
  if (!userId || String(userId).trim() === "") {
    return NextResponse.json({ message: "User id tidak valid." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const index = db.users.findIndex((item) => item.id === userId);
    if (index === -1) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    const target = db.users[index];
    if (target.role === "admin") {
      return { error: "Akun admin tidak bisa dihapus.", status: 400 };
    }

    if (target.id === currentUser.id) {
      return { error: "Admin tidak bisa menghapus akunnya sendiri.", status: 400 };
    }

    const activeAdminsAfterDelete =
      target.role === "admin" && normalizeUserStatus(target.status) === "active" ? countActiveAdmins(db.users) - 1 : countActiveAdmins(db.users);
    if (activeAdminsAfterDelete <= 0) {
      return { error: "Minimal harus ada satu admin aktif.", status: 400 };
    }

    db.users.splice(index, 1);
    db.sessions = db.sessions.filter((session) => session.userId !== userId);
    db.purchases = db.purchases.filter((purchase) => purchase.userId !== userId);

    return { deletedId: userId };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  return NextResponse.json({
    message: "User berhasil dihapus.",
    deletedId: result.deletedId
  });
}
