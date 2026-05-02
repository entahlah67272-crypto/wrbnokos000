import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";

export async function GET() {
  const db = await readDb();
  const popup = db.popup && typeof db.popup === "object" ? db.popup : null;
  const hasContent = Boolean(popup?.imageUrl || popup?.title || popup?.content || popup?.buttonText);

  if (!popup || !popup.enabled || !hasContent) {
    return NextResponse.json({
      enabled: false,
      popup: null
    });
  }

  return NextResponse.json({
    enabled: true,
    popup: {
      title: String(popup.title || ""),
      content: String(popup.content || ""),
      imageUrl: String(popup.imageUrl || ""),
      buttonText: String(popup.buttonText || ""),
      buttonLink: String(popup.buttonLink || ""),
      closeAfter: Math.max(0, Math.floor(Number(popup.closeAfter) || 0))
    }
  });
}
