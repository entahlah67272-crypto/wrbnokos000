import { NextResponse } from "next/server";
import { readDb, updateDb } from "@/lib/db";
import { getPageViewData } from "@/lib/analytics";

export async function POST(request) {
  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }

  const pathname = String(payload?.pathname || "/").substring(0, 255);
  const visitorId = String(payload?.visitorId || "").substring(0, 100);

  if (!pathname || !visitorId) {
    return NextResponse.json({ success: false }, { status: 400 });
  }

  const userAgent = request.headers.get("user-agent") || "";
  const ip = request.headers.get("x-forwarded-for") || "127.0.0.1";

  try {
    // Add timeout to prevent hanging (10 seconds max for analytics)
    const result = await Promise.race([
      updateDb((db) => {
        // Ensure pageViews is an array with smart data preservation
        if (!Array.isArray(db.pageViews)) {
          // If pageViews exists but corrupted, try to rescue it
          if (db.pageViews && typeof db.pageViews === "object" && !Array.isArray(db.pageViews)) {
            // Try to convert object to array if it looks like array data
            try {
              const values = Object.values(db.pageViews);
              if (values.length > 0) {
                db.pageViews = values;
              } else {
                db.pageViews = [];
              }
            } catch {
              // Keep trying - preserve any existing data
              db.pageViews = [];
            }
          } else if (db.pageViews) {
            // If it's something else, wrap it in array to preserve
            db.pageViews = [db.pageViews];
          } else {
            // Only initialize as empty if truly nothing exists
            db.pageViews = [];
          }
        }

        const pageView = getPageViewData(pathname, visitorId, userAgent, ip);
        
        // Double-check it's still array before pushing
        if (!Array.isArray(db.pageViews)) {
          db.pageViews = [pageView];
        } else {
          db.pageViews.push(pageView);
        }

        return { success: true, pageView };
      }),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error("Analytics track timeout")), 10_000)
      )
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[ANALYTICS] Track error:", error?.message || String(error));
    // Still return success to not break client, but log the error
    // This is acceptable for analytics - don't let it block user experience
    return NextResponse.json({ success: true }, { status: 200 });
  }
}
