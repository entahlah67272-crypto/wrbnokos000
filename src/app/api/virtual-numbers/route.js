import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const db = await readDb();
  const virtualNumbers = db.virtualNumbers
    .filter((item) => item.active)
    .sort((a, b) => a.price - b.price);

  return NextResponse.json({ virtualNumbers });
}
