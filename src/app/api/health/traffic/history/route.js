import { readDbReadonly } from "@/lib/db";

export const dynamic = "force-dynamic";

function toDate(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toHourKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
}

function sanitizeTrafficEvent(event) {
  const timestamp = toDate(event?.timestamp);
  if (!timestamp) {
    return null;
  }

  const method = String(event?.method || "GET").toUpperCase();
  const path = String(event?.path || event?.pathname || "/").trim() || "/";
  const statusCode = Math.floor(Number(event?.statusCode));

  return {
    timestamp: timestamp.toISOString(),
    source: String(event?.source || "unknown").trim() || "unknown",
    method,
    path,
    statusCode: Number.isFinite(statusCode) ? statusCode : 200,
    responseTime: Math.max(0, Math.floor(Number(event?.responseTime) || 0))
  };
}

function mapPageViewToTrafficEvent(pageView) {
  const timestamp = toDate(pageView?.timestamp);
  if (!timestamp) {
    return null;
  }

  return {
    timestamp: timestamp.toISOString(),
    source: String(pageView?.visitorId || "pageview").trim() || "pageview",
    method: "GET",
    path: String(pageView?.pathname || "/").trim() || "/",
    statusCode: 200,
    responseTime: 0
  };
}

function normalizeEvents(db) {
  const directTraffic = (Array.isArray(db?.trafficHistory) ? db.trafficHistory : [])
    .map(sanitizeTrafficEvent)
    .filter(Boolean);

  if (directTraffic.length > 0) {
    return {
      sourceData: "trafficHistory",
      events: directTraffic
    };
  }

  const fallbackTraffic = (Array.isArray(db?.pageViews) ? db.pageViews : [])
    .map(mapPageViewToTrafficEvent)
    .filter(Boolean);

  return {
    sourceData: fallbackTraffic.length > 0 ? "pageViews" : "none",
    events: fallbackTraffic
  };
}

export async function GET() {
  try {
    const db = await readDbReadonly();
    const now = new Date();
    const { sourceData, events } = normalizeEvents(db);

    const bySource = {};
    const byStatus = {};
    const byEndpoint = {};

    events.forEach((event) => {
      bySource[event.source] = Number(bySource[event.source] || 0) + 1;

      const statusCategory = String(event.statusCode);
      byStatus[statusCategory] = Number(byStatus[statusCategory] || 0) + 1;

      const endpointKey = `${event.method} ${event.path}`;
      byEndpoint[endpointKey] = Number(byEndpoint[endpointKey] || 0) + 1;
    });

    const topEndpoints = Object.entries(byEndpoint)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([endpoint, count]) => ({ endpoint, count }));

    const hourBuckets = new Map();
    const last24Start = new Date(now.getTime() - (23 * 60 * 60 * 1000));

    events.forEach((event) => {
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

    const totalRequests = events.length;
    const successRequests = events.filter((e) => e.statusCode >= 200 && e.statusCode < 300).length;
    const errorRequests = events.filter((e) => e.statusCode >= 400).length;
    const avgResponseTime = totalRequests > 0
      ? Math.round(events.reduce((sum, e) => sum + Number(e.responseTime || 0), 0) / totalRequests)
      : 0;

    return Response.json({
      timestamp: now.toISOString(),
      sourceData,
      summary: {
        totalRequests,
        successRequests,
        errorRequests,
        successRate: totalRequests > 0 ? Number(((successRequests / totalRequests) * 100).toFixed(2)) : 0,
        avgResponseTime
      },
      last24Hours,
      bySource,
      byStatus,
      topEndpoints
    });
  } catch (error) {
    console.error("Error fetching traffic history:", error);

    return Response.json(
      {
        timestamp: new Date().toISOString(),
        sourceData: "none",
        summary: {
          totalRequests: 0,
          successRequests: 0,
          errorRequests: 0,
          successRate: 0,
          avgResponseTime: 0
        },
        last24Hours: [],
        bySource: {},
        byStatus: {},
        topEndpoints: [],
        error: error?.message || "Failed to fetch traffic history"
      },
      { status: 500 }
    );
  }
}
