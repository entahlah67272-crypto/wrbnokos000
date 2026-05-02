import { NextResponse } from "next/server";
import { readDb, updateDb } from "@/lib/db";
import { createSession, sanitizeUser, setSessionCookie } from "@/lib/auth";

export async function POST(req) {
  try {
    const { token } = await req.json();

    if (!token) {
      return NextResponse.json({ message: "Token verifikasi diperlukan." }, { status: 400 });
    }

    const db = await readDb();
    const verificationRecord = db.accountVerificationTokens.find((r) => r.token === token);

    if (!verificationRecord) {
      return NextResponse.json({ message: "Link verifikasi tidak valid atau sudah digunakan." }, { status: 404 });
    }

    const user = db.users.find((u) => u.id === verificationRecord.userId);
    if (!user) {
      return NextResponse.json({ message: "User tidak ditemukan." }, { status: 404 });
    }

    // Update user to verified
    await updateDb(async (db) => {
      const userIndex = db.users.findIndex((u) => u.id === verificationRecord.userId);
      if (userIndex !== -1) {
        db.users[userIndex].emailVerified = true;
        db.users[userIndex].updatedAt = new Date().toISOString();
      }

      // Delete the verification token
      db.accountVerificationTokens = db.accountVerificationTokens.filter((r) => r.token !== token);
    });

    // Automatically log the user in after successful verification
    const { token: sessionToken, expiresAt } = await createSession(user.id);
    const response = NextResponse.json({ 
      message: "Akun Anda berhasil diverifikasi! Selamat datang di ARYANOKOS.",
      user: sanitizeUser({ ...user, emailVerified: true })
    });

    setSessionCookie(response, sessionToken, expiresAt);
    return response;
  } catch (error) {
    console.error("[VerifyAccount] Error:", error);
    return NextResponse.json({ message: "Gagal memproses verifikasi akun." }, { status: 500 });
  }
}
