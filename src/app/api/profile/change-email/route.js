import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { generateToken } from "@/lib/security";
import { sendEmailChangeVerification } from "@/lib/email";
import { getSiteUrl } from "@/lib/site-url";
import { getRequestMetadata } from "@/lib/request-metadata";

export async function POST(req) {
  const auth = await getAuthContext();
  if (!auth.user) {
    return NextResponse.json({ message: "Sesi Anda telah berakhir. Silakan login kembali." }, { status: 401 });
  }

  if (auth.isSuspended) {
    return NextResponse.json({ message: "Akun Anda sedang disuspend." }, { status: 403 });
  }

  try {
    const { newEmail } = await req.json();
    const requestMetadata = getRequestMetadata(req);

    if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      return NextResponse.json({ message: "Format email tidak valid." }, { status: 400 });
    }

    const targetEmail = newEmail.toLowerCase().trim();

    if (targetEmail === auth.user.email.toLowerCase()) {
      return NextResponse.json({ message: "Email baru tidak boleh sama dengan email saat ini." }, { status: 400 });
    }

    const db = await readDb();
    const isTaken = db.users.some(
      (u) => u.email.toLowerCase() === targetEmail && u.id !== auth.user.id
    );

    if (isTaken) {
      return NextResponse.json({ message: "Email ini sudah digunakan oleh akun lain." }, { status: 400 });
    }

    const token = generateToken();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 Menit

    await updateDb(async (db) => {
      // Hapus permintaan lama dari user ini jika ada
      db.emailChangeRequests = db.emailChangeRequests.filter((r) => r.userId !== auth.user.id);
      
      db.emailChangeRequests.push({
        userId: auth.user.id,
        currentEmail: auth.user.email,
        newEmail: targetEmail,
        token,
        expiresAt,
        createdAt: new Date().toISOString()
      });
    });

    const siteUrl = getSiteUrl();
    const verificationLink = `${siteUrl}/verify-email?token=${token}`;

    await sendEmailChangeVerification(
      targetEmail,
      auth.user.name,
      verificationLink,
      auth.user.language || "id",
      requestMetadata
    );

    return NextResponse.json({ 
      message: `Link verifikasi telah dikirim ke ${targetEmail}. Silakan cek kotak masuk atau folder spam Anda.` 
    });
  } catch (error) {
    console.error("[ChangeEmail] Error:", error);
    return NextResponse.json({ message: "Gagal memproses permintaan perubahan email." }, { status: 500 });
  }
}
