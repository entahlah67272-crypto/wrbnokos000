import { updateDb } from "@/lib/db";

export const dynamic = "force-dynamic";

async function logTrafficEvent(source, method, path, statusCode, responseTime) {
  try {
    const event = {
      timestamp: new Date().toISOString(),
      source,
      method,
      path,
      statusCode,
      responseTime,
      hour: new Date().getHours(),
      date: new Date().toLocaleDateString("id-ID"),
    };

    // Keep only last 30 days of history
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    await updateDb((db) => {
      if (!db.trafficHistory) {
        db.trafficHistory = [];
      }

      db.trafficHistory = db.trafficHistory.filter((event) => {
        const eventDate = new Date(event.timestamp);
        return eventDate > thirtyDaysAgo;
      });

      db.trafficHistory.push(event);
    });
    return true;
  } catch (error) {
    console.error("Failed to log traffic event:", error);
    return false;
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { source, method, path, statusCode, responseTime } = body;

    if (!source || !method || !path) {
      return Response.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    await logTrafficEvent(source, method, path, statusCode || 200, responseTime || 0);

    return Response.json({
      logged: true,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in traffic logging:", error);
    return Response.json(
      { error: error.message },
      { status: 500 }
    );
  }
}
