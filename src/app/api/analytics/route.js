import { NextResponse } from "next/server";
import { readDb, updateDb } from "@/lib/db";
import { 
  getPageViewData, 
  getAnalyticsSummary, 
  getActiveVisitors, 
  getPageStats, 
  getVisitorStats 
} from "@/lib/analytics";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 403 });
  }

  try {
    const db = await readDb();
    const pageViews = Array.isArray(db.pageViews) ? db.pageViews : [];

    return NextResponse.json({
      summary: getAnalyticsSummary(pageViews),
      activeVisitors: getActiveVisitors(pageViews),
      pageStats: getPageStats(pageViews),
      visitorStats: getVisitorStats(pageViews),
      totalRecords: pageViews.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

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
    await updateDb((db) => {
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
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

