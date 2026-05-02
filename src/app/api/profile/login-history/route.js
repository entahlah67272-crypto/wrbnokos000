import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const db = await readDb();
  
  // Filter history for current user and sort by newest
  const history = (db.loginHistory || [])
    .filter(log => log.userId === currentUser.id)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 50); // Limit to last 50 entries

  return NextResponse.json({
    history
  });
}
