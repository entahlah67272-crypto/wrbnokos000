import { getAuthContext } from "@/lib/auth";
import { readDbReadonly } from "@/lib/db";

export const dynamic = "force-dynamic";

function toDate(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toHourKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
}

function normalizeTrafficEvent(event) {
  const timestamp = toDate(event?.timestamp);
  if (!timestamp) {
    return null;
  }

  const method = String(event?.method || "GET").toUpperCase();
  const path = String(event?.path || "/").trim() || "/";
  const statusCode = Math.floor(Number(event?.statusCode));

  return {
    timestamp: timestamp.toISOString(),
    source: String(event?.source || "").trim(),
    method,
    path,
    statusCode: Number.isFinite(statusCode) ? statusCode : 200,
    responseTime: Math.max(0, Math.floor(Number(event?.responseTime) || 0))
  };
}

function isEventBelongsToUser(event, userId) {
  const normalizedUserId = String(userId || "").trim();
  if (!normalizedUserId) {
    return false;
  }

  const source = String(event?.source || "").trim();
  const path = String(event?.path || "").trim();

  return (
    source === normalizedUserId ||
    source === `user:${normalizedUserId}` ||
    path.includes(`/user/${normalizedUserId}`) ||
    path.includes(`userId=${encodeURIComponent(normalizedUserId)}`)
  );
}

export async function GET() {
  try {
    const { userRecord } = await getAuthContext();

    if (!userRecord) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = await readDbReadonly();
    const userId = String(userRecord.id || "").trim();

    const trafficHistory = (Array.isArray(db?.trafficHistory) ? db.trafficHistory : [])
      .map(normalizeTrafficEvent)
      .filter(Boolean)
      .filter((event) => isEventBelongsToUser(event, userId));

    const now = new Date();
    const hourBuckets = new Map();
    const last24Start = new Date(now.getTime() - (23 * 60 * 60 * 1000));

    trafficHistory.forEach((event) => {
      const timestamp = toDate(event.timestamp);
      if (!timestamp || timestamp < last24Start) {
        return;
      }

      const key = toHourKey(timestamp);
      const current = hourBuckets.get(key) || {
        requests: 0,
        responseTotal: 0,
        successCount: 0,
        errorCount: 0
      };

      current.requests += 1;
      current.responseTotal += Number(event.responseTime || 0);
      if (event.statusCode >= 200 && event.statusCode < 300) {
        current.successCount += 1;
      }
      if (event.statusCode >= 400) {
        current.errorCount += 1;
      }

      hourBuckets.set(key, current);
    });

    const last24Hours = [];
    for (let i = 23; i >= 0; i -= 1) {
      const bucketDate = new Date(now.getTime() - (i * 60 * 60 * 1000));
      const key = toHourKey(bucketDate);
      const bucket = hourBuckets.get(key) || {
        requests: 0,
        responseTotal: 0,
        successCount: 0,
        errorCount: 0
      };

      last24Hours.push({
        time: `${String(bucketDate.getHours()).padStart(2, "0")}:00`,
        requests: bucket.requests,
        avgResponseTime: bucket.requests > 0 ? Math.round(bucket.responseTotal / bucket.requests) : 0,
        successCount: bucket.successCount,
        errorCount: bucket.errorCount
      });
    }

    const byEndpoint = {};
    trafficHistory.forEach((event) => {
      const key = `${event.method} ${event.path}`;
      byEndpoint[key] = Number(byEndpoint[key] || 0) + 1;
    });

    const topEndpoints = Object.entries(byEndpoint)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([endpoint, count]) => ({ endpoint, count }));

    const totalRequests = trafficHistory.length;
    const successRequests = trafficHistory.filter((e) => e.statusCode >= 200 && e.statusCode < 300).length;
    const errorRequests = trafficHistory.filter((e) => e.statusCode >= 400).length;
    const avgResponseTime = totalRequests > 0
      ? Math.round(trafficHistory.reduce((sum, e) => sum + Number(e.responseTime || 0), 0) / totalRequests)
      : 0;

    return Response.json({
      timestamp: now.toISOString(),
      userId,
      summary: {
        totalRequests,
        successRequests,
        errorRequests,
        successRate: totalRequests > 0 ? Number(((successRequests / totalRequests) * 100).toFixed(2)) : 0,
        avgResponseTime
      },
      last24Hours,
      topEndpoints
    });
  } catch (error) {
    console.error("Error fetching user stats:", error);

    return Response.json(
      {
        timestamp: new Date().toISOString(),
        summary: {
          totalRequests: 0,
          successRequests: 0,
          errorRequests: 0,
          successRate: 0,
          avgResponseTime: 0
        },
        last24Hours: [],
        topEndpoints: [],
        error: error?.message || "Failed to fetch user stats"
      },
      { status: 500 }
    );
  }
}
