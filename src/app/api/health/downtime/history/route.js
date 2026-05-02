import { readDbReadonly } from "@/lib/db";

export const dynamic = "force-dynamic";

function toDate(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toHourKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
}

export async function GET() {
  try {
    const db = await readDbReadonly();
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));

    const downtimeHistory = (Array.isArray(db?.downtimeHistory) ? db.downtimeHistory : [])
      .filter((event) => {
        const date = toDate(event?.timestamp);
        return Boolean(date) && date > thirtyDaysAgo;
      });

    const services = {};

    downtimeHistory.forEach((event) => {
      const serviceName = String(event?.service || "").trim().toLowerCase();
      const timestamp = toDate(event?.timestamp);
      if (!serviceName || !timestamp) {
        return;
      }

      if (!services[serviceName]) {
        services[serviceName] = {
          service: serviceName,
          totalIncidents: 0,
          lastIncident: null,
          byHour: {}
        };
      }

      const stat = services[serviceName];
      stat.totalIncidents += 1;

      if (!stat.lastIncident || timestamp > new Date(stat.lastIncident)) {
        stat.lastIncident = timestamp.toISOString();
      }

      const hour = timestamp.getHours();
      stat.byHour[hour] = Number(stat.byHour[hour] || 0) + 1;
    });

    const hourCounts = new Map();
    const last24Start = new Date(now.getTime() - (23 * 60 * 60 * 1000));

    downtimeHistory.forEach((event) => {
      const timestamp = toDate(event?.timestamp);
      if (!timestamp || timestamp < last24Start) {
        return;
      }
      const key = toHourKey(timestamp);
      hourCounts.set(key, Number(hourCounts.get(key) || 0) + 1);
    });

    const last24Hours = [];
    for (let i = 23; i >= 0; i -= 1) {
      const bucketDate = new Date(now.getTime() - (i * 60 * 60 * 1000));
      const key = toHourKey(bucketDate);

      last24Hours.push({
        hour: `${String(bucketDate.getHours()).padStart(2, "0")}:00`,
        date: bucketDate.toLocaleDateString("id-ID"),
        incidents: Number(hourCounts.get(key) || 0)
      });
    }

    return Response.json({
      timestamp: now.toISOString(),
      services,
      last24Hours,
      totalEvents: downtimeHistory.length
    });
  } catch (error) {
    console.error("Error fetching downtime history:", error);

    return Response.json(
      {
        timestamp: new Date().toISOString(),
        services: {},
        last24Hours: [],
        totalEvents: 0,
        error: error?.message || "Failed to fetch downtime history"
      },
      { status: 500 }
    );
  }
}
