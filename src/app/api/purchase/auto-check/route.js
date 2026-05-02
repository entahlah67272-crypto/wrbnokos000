import { NextResponse } from "next/server";
import { autoCheckOtpStatus } from "@/lib/auto-order-check";

/**
 * Auto-check OTP status for all pending orders
 * This endpoint can be called by external cron services or scheduled tasks
 * 
 * Security: Should be protected by an API key/secret in production
 * Query params:
 *   - secret: Optional secret key for security (configure in .env as AUTO_CHECK_SECRET)
 */
export async function POST(request) {
  try {
    // Security check: validate secret if configured
    const secret = process.env.AUTO_CHECK_SECRET;
    const searchParams = new URL(request.url).searchParams;
    const providedSecret = searchParams.get("secret");

    if (!secret) {
      console.warn("[AUTO-CHECK] FAILED: AUTO_CHECK_SECRET is not configured in .env. Blocking access for safety.");
      return NextResponse.json({ message: "Unauthorized. Key not configured." }, { status: 401 });
    }

    if (providedSecret !== secret) {
      console.warn("[AUTO-CHECK] FAILED: Invalid secret provided.");
      return NextResponse.json({ message: "Unauthorized. Invalid secret." }, { status: 401 });
    }

    const result = await autoCheckOtpStatus();

    return NextResponse.json(
      {
        message: "Auto-check OTP status completed.",
        checkedCount: result?.checkedCount || 0,
        updatedCount: result?.updatedCount || 0,
        notificationCount: result?.notificationCount || 0,
        timestamp: new Date().toISOString()
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[AUTO-CHECK] Error:", error);
    return NextResponse.json(
      {
        message: "Error during auto-check operation.",
        error: error?.message || "Unknown error"
      },
      { status: 500 }
    );
  }
}

/**
 * GET endpoint for cron services that don't support POST
 */
export async function GET(request) {
  return POST(request);
}
