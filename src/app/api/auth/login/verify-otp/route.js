import { NextResponse } from "next/server";
import { verifyOtp, resendOtp } from "@/lib/otp-auth";
import { updateDb } from "@/lib/db";
import { createSession, setSessionCookie, rememberLastLoginMethod, sanitizeUser } from "@/lib/auth";
import { getRequestMetadata } from "@/lib/request-metadata";
import { generateId } from "@/lib/security";
import { createUniqueReferralCode } from "@/lib/referral";

export async function POST(request) {
  const { sessionId, otp, action } = await request.json();
  const requestMetadata = getRequestMetadata(request);

  if (action === "resend") {
    const result = await resendOtp(sessionId, requestMetadata);
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: 400 });
    }
    return NextResponse.json({ 
      message: result.message,
      expiresAt: result.expiresAt 
    });
  }

  const result = await verifyOtp(sessionId, otp);
  if (!result.success) {
    return NextResponse.json({ message: result.message }, { status: 400 });
  }

  const { userData, provider } = result;

  let user = null;
  await updateDb((db) => {
    let existingUser = db.users.find((u) => {
      if (provider === "google" && userData.googleId) {
        return u.googleId === userData.googleId;
      }
      if (provider === "github" && userData.githubId) {
        return u.githubId === userData.githubId;
      }
      if (provider === "telegram" && userData.telegramId) {
        return u.telegramId === userData.telegramId;
      }
      if ((provider === "whatsapp" || provider === "whatsapp_register") && userData.whatsapp) {
        return u.whatsapp === userData.whatsapp;
      }
      return u.email === userData.email;
    });

    if (existingUser) {
      existingUser.lastLogin = new Date().toISOString();
      if (userData.email && !existingUser.email) {
        existingUser.email = userData.email;
      }
      if (userData.whatsapp && !existingUser.whatsapp) {
        existingUser.whatsapp = userData.whatsapp;
      }
      if (userData.name && !existingUser.name) {
        existingUser.name = userData.name;
      }
      if (userData.avatarUrl && !existingUser.avatarUrl) {
        existingUser.avatarUrl = userData.avatarUrl;
      }
      user = existingUser;
    } else {
      user = {
        id: userData.id || generateId("usr"),
        email: userData.email || "",
        whatsapp: userData.whatsapp || "",
        name: userData.name || "",
        passwordHash: userData.passwordHash || "",
        passwordSalt: userData.passwordSalt || "",
        avatarUrl: userData.avatarUrl || "",
        googleId: provider === "google" ? userData.googleId : null,
        githubId: provider === "github" ? userData.githubId : null,
        telegramId: provider === "telegram" ? userData.telegramId : null,
        status: "active",
        emailVerified: userData.email ? true : false,
        whatsappVerified: userData.whatsapp ? true : false,
        balance: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        role: "user",
        language: userData.language || "id",
        referralCode: "",
        referredBy: userData.referredBy || "",
        referredByCode: userData.referredByCode || "",
        referredAt: userData.referredAt || ""
      };
      user.referralCode = createUniqueReferralCode(user, db.users);
      db.users.push(user);
    }
  });

  if (!user) {
    return NextResponse.json({ message: "Gagal membuat/memperbarui pengguna." }, { status: 500 });
  }

  const { token, expiresAt } = await createSession(user.id, {
    ip: requestMetadata?.ip || "unknown",
    userAgent: requestMetadata?.userAgent || "unknown",
    provider: provider
  });

  const response = NextResponse.json({
    verified: true,
    user: sanitizeUser(user)
  });

  setSessionCookie(response, token, expiresAt);
  rememberLastLoginMethod(response, user, provider);

  return response;
}
