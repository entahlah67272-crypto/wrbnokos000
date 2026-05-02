import { updateDb } from "@/lib/db";

export const dynamic = "force-dynamic";

async function logDowntimeEvent(serviceName, status, responseTime) {
  try {
    const event = {
      service: serviceName,
      status,
      responseTime,
      timestamp: new Date().toISOString(),
      date: new Date().toLocaleDateString("id-ID"),
      hour: new Date().getHours(),
    };

    // Keep only last 30 days of history
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    await updateDb((db) => {
      if (!db.downtimeHistory) {
        db.downtimeHistory = [];
      }

      db.downtimeHistory = db.downtimeHistory.filter((event) => {
        const eventDate = new Date(event.timestamp);
        return eventDate > thirtyDaysAgo;
      });

      db.downtimeHistory.push(event);
    });
    return true;
  } catch (error) {
    console.error("Failed to log downtime event:", error);
    return false;
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { service, status, responseTime } = body;

    if (!service || !status) {
      return Response.json(
        { error: "Missing service or status" },
        { status: 400 }
      );
    }

    // Only log if status is not healthy
    if (status !== "healthy") {
      await logDowntimeEvent(service, status, responseTime || 0);
    }

    return Response.json({
      logged: true,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in downtime logging:", error);
    return Response.json(
      { error: error.message },
      { status: 500 }
    );
  }
}
