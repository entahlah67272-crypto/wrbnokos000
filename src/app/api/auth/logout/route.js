import { NextResponse } from "next/server";
import { clearSessionCookie, deleteSession, getAuthContext, rememberLastLoginMethod } from "@/lib/auth";

export async function POST() {
  try {
    const auth = await getAuthContext();
    if (auth.token) {
      await deleteSession(auth.token);
    }

    const response = NextResponse.json({ message: "Logout berhasil." });
    rememberLastLoginMethod(response, auth.userRecord, auth.session?.provider);
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return NextResponse.json({ message: error?.message || "Logout gagal diproses." }, { status: error?.status || 500 });
  }
}
