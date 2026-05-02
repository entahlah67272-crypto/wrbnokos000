import { NextResponse } from "next/server";
import { autoCancelExpiredOrders } from "@/lib/auto-order-check";

/**
 * Auto-cancel orders that have been pending for more than 5 minutes
 * Automatically refunds the user's balance
 * 
 * This endpoint can be called by external cron services or scheduled tasks
 * 
 * Security: Should be protected by an API key/secret in production
 * Query params:
 *   - secret: Optional secret key for security (configure in .env as AUTO_CANCEL_SECRET)
 */
export async function POST(request) {
  try {
    // Security check: validate secret if configured
    const secret = process.env.AUTO_CANCEL_SECRET;
    const searchParams = new URL(request.url).searchParams;
    const providedSecret = searchParams.get("secret");

    if (!secret) {
      console.warn("[AUTO-CANCEL] FAILED: AUTO_CANCEL_SECRET is not configured. Blocking for safety.");
      return NextResponse.json({ message: "Unauthorized. Key not configured." }, { status: 401 });
    }

    if (providedSecret !== secret) {
      console.warn("[AUTO-CANCEL] FAILED: Invalid secret provided.");
      return NextResponse.json({ message: "Unauthorized. Invalid secret." }, { status: 401 });
    }

    const result = await autoCancelExpiredOrders();

    return NextResponse.json(
      {
        message: "Auto-cancel expired orders completed.",
        canceledCount: result?.canceledCount || 0,
        refundedTotal: result?.refundedTotal || 0,
        timestamp: new Date().toISOString()
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[AUTO-CANCEL] Error:", error);
    return NextResponse.json(
      {
        message: "Error during auto-cancel operation.",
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
