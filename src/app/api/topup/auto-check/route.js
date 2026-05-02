import { NextResponse } from "next/server";
import { autoCheckPendingTopups } from "@/lib/auto-topup-check";

function resolveSecret() {
  return String(process.env.AUTO_TOPUP_CHECK_SECRET || process.env.AUTO_CHECK_SECRET || "").trim();
}

export async function POST(request) {
  try {
    const expectedSecret = resolveSecret();
    const searchParams = new URL(request.url).searchParams;
    const providedSecret = String(searchParams.get("secret") || "").trim();

    if (!expectedSecret) {
      console.warn("[AUTO-TOPUP] FAILED: AUTO_TOPUP_CHECK_SECRET/AUTO_CHECK_SECRET is not configured.");
      return NextResponse.json({ message: "Unauthorized. Key not configured." }, { status: 401 });
    }

    if (providedSecret !== expectedSecret) {
      console.warn("[AUTO-TOPUP] FAILED: Invalid secret provided.");
      return NextResponse.json({ message: "Unauthorized. Invalid secret." }, { status: 401 });
    }

    const result = await autoCheckPendingTopups();

    return NextResponse.json(
      {
        message: "Auto-check topup completed.",
        checkedCount: result?.checkedCount || 0,
        updatedCount: result?.updatedCount || 0,
        creditedCount: result?.creditedCount || 0,
        notificationCount: result?.notificationCount || 0,
        timestamp: new Date().toISOString()
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[AUTO-TOPUP] Error:", error);
    return NextResponse.json(
      {
        message: "Error during auto-topup operation.",
        error: error?.message || "Unknown error"
      },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return POST(request);
}
