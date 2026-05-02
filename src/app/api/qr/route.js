import { NextResponse } from "next/server";
import QRCode from "qrcode";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const text = searchParams.get("text");
  const size = parseInt(searchParams.get("size") || "280", 10);

  if (!text) {
    return new NextResponse("Missing text parameter", { status: 400 });
  }

  try {
    // Generate QR code as Buffer
    const qrBuffer = await QRCode.toBuffer(text, {
      width: size,
      margin: 2,
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
      errorCorrectionLevel: "M"
    });

    return new NextResponse(qrBuffer, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("QR Generation Error:", error);
    return new NextResponse("Failed to generate QR code", { status: 500 });
  }
}
