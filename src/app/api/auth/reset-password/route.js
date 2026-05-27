import { NextResponse } from "next/server";
import { updateDb } from "@/lib/db";
import { hashPassword } from "@/lib/security";
import { isStrongPassword } from "@/lib/sanitization";
import {
  consumeAuthRateLimit,
  getAuthRateLimitKey,
  getClientIpFromRequest
} from "@/lib/auth-rate-limit";

export async function POST(req) {
  try {
    // SECURITY: Rate limit to prevent brute-forcing reset tokens.
    const clientIp = getClientIpFromRequest(req);
    const rateLimit = consumeAuthRateLimit(
      getAuthRateLimitKey("reset-password:ip", clientIp),
      { limit: 10, windowMs: 15 * 60 * 1000 }
    );
    if (rateLimit.limited) {
      const response = NextResponse.json(
        { message: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi." },
        { status: 429 }
      );
      response.headers.set("retry-after", String(rateLimit.retryAfterSeconds || 60));
      return response;
    }

    const payload = await req.json();
    const token = String(payload?.token || "").trim();
    const password = typeof payload?.password === "string" ? payload.password : "";

    if (!token || !password) {
      return NextResponse.json({ message: "Token dan password harus diisi." }, { status: 400 });
    }

    if (!/^[a-f0-9]{32,128}$/i.test(token)) {
      return NextResponse.json({ message: "Format token reset tidak valid." }, { status: 400 });
    }

    if (!isStrongPassword(password)) {
      return NextResponse.json(
        { message: "Password harus 8-72 karakter, mengandung huruf dan angka, tanpa spasi di awal/akhir." },
        { status: 400 }
      );
    }

    const { hash, salt } = await hashPassword(password);
    
    let errorResponse = null;

    const success = await updateDb(async (db) => {
      const tokenIndex = db.passwordResetTokens.findIndex(
        (t) => t.token === token && !t.used
      );

      if (tokenIndex === -1) {
        errorResponse = { message: "Token tidak valid atau sudah digunakan.", status: 400 };
        return false;
      }

      const resetToken = db.passwordResetTokens[tokenIndex];
      const now = new Date();
      const expiresAt = new Date(resetToken.expiresAt);

      if (now > expiresAt) {
        errorResponse = { message: "Token sudah kedaluwarsa (5 menit).", status: 410 };
        // Clean up expired token
        db.passwordResetTokens.splice(tokenIndex, 1);
        return false;
      }

      const userIndex = db.users.findIndex(
        (u) => u.email.toLowerCase() === resetToken.email.toLowerCase()
      );

      if (userIndex === -1) {
        errorResponse = { message: "User tidak ditemukan.", status: 404 };
        return false;
      }

      // Update password
      db.users[userIndex].passwordHash = hash;
      db.users[userIndex].passwordSalt = salt;
      db.users[userIndex].updatedAt = new Date().toISOString();

      // Mark token as used (single use)
      db.passwordResetTokens[tokenIndex].used = true;
      
      // Optionally remove user's active sessions to force re-login
      db.sessions = db.sessions.filter(s => s.userId !== db.users[userIndex].id);

      return true;
    });

    if (!success) {
      return NextResponse.json(
        { message: errorResponse?.message || "Gagal mereset password." },
        { status: errorResponse?.status || 400 }
      );
    }

    return NextResponse.json({ message: "Password berhasil direset. Silakan login kembali." });
  } catch (error) {
    console.error("[ResetPassword] Error:", error);
    return NextResponse.json({ message: "Terjadi kesalahan internal." }, { status: 500 });
  }
}
