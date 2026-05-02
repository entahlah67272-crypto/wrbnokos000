import { NextResponse } from "next/server";
import { readDb, updateDb } from "@/lib/db";

export async function POST(req) {
  try {
    const { token } = await req.json();

    if (!token) {
      return NextResponse.json({ message: "Token verifikasi diperlukan." }, { status: 400 });
    }

    const db = await readDb();
    const request = db.emailChangeRequests.find((r) => r.token === token);

    if (!request) {
      return NextResponse.json({ message: "Link verifikasi tidak valid atau sudah digunakan." }, { status: 404 });
    }

    const expiresAt = new Date(request.expiresAt).getTime();
    if (Date.now() > expiresAt) {
      // Hapus yang kadaluwarsa
      await updateDb(async (db) => {
        db.emailChangeRequests = db.emailChangeRequests.filter((r) => r.token !== token);
      });
      return NextResponse.json({ message: "Link verifikasi sudah kedaluwarsa. Silakan ajukan ulang perubahan email." }, { status: 400 });
    }

    // Cek lagi apakah email baru sudah diambil orang lain sejak request dibuat
    const isTaken = db.users.some(
      (u) => u.email.toLowerCase() === request.newEmail.toLowerCase() && u.id !== request.userId
    );

    if (isTaken) {
      await updateDb(async (db) => {
        db.emailChangeRequests = db.emailChangeRequests.filter((r) => r.token !== token);
      });
      return NextResponse.json({ message: "Email tujuan sudah digunakan oleh akun lain." }, { status: 400 });
    }

    await updateDb(async (db) => {
      // Update email user
      const userIndex = db.users.findIndex((u) => u.id === request.userId);
      if (userIndex !== -1) {
        db.users[userIndex].email = request.newEmail;
        db.users[userIndex].updatedAt = new Date().toISOString();
      }

      // Hapus request ini dan request lain milik user ini
      db.emailChangeRequests = db.emailChangeRequests.filter((r) => r.userId !== request.userId);
    });

    return NextResponse.json({ 
      message: "Email Anda berhasil diperbarui. Silakan gunakan email baru Anda untuk login selanjutnya." 
    });
  } catch (error) {
    console.error("[ConfirmEmail] Error:", error);
    return NextResponse.json({ message: "Gagal memproses verifikasi email." }, { status: 500 });
  }
}
