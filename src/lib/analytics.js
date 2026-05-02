/**
 * Analytics & Visitor Tracking Utilities
 */

export function generateVisitorId() {
  return `visitor_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

export function getPageViewData(pathname, visitorId, userAgent, ip) {
  return {
    id: `pv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    visitorId,
    pathname,
    userAgent: String(userAgent || "").substring(0, 255),
    ip: String(ip || "").substring(0, 50),
    timestamp: new Date().toISOString(),
    duration: 0 // Will be updated when visitor leaves
  };
}

export function getActiveVisitors(pageViews, minutesActive = 5) {
  const now = new Date();
  const cutoffTime = new Date(now.getTime() - minutesActive * 60 * 1000);

  const activeVisitors = new Map();

  pageViews.forEach((pv) => {
    try {
      const pvTime = new Date(pv.timestamp);
      if (pvTime > cutoffTime) {
        const visitorId = String(pv.visitorId || "");
        if (visitorId && !activeVisitors.has(visitorId)) {
          activeVisitors.set(visitorId, {
            visitorId,
            lastSeen: pv.timestamp,
            pathname: pv.pathname,
            ip: pv.ip,
            userAgent: pv.userAgent
          });
        }
      }
    } catch {
      // Ignore invalid entries
    }
  });

  return Array.from(activeVisitors.values()).sort(
    (a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime()
  );
}

export function getPageStats(pageViews) {
  const stats = new Map();

  pageViews.forEach((pv) => {
    const pathname = String(pv.pathname || "/");
    if (!stats.has(pathname)) {
      stats.set(pathname, {
        pathname,
        count: 0,
        uniqueVisitors: new Set(),
        lastViewed: pv.timestamp
      });
    }

    const stat = stats.get(pathname);
    stat.count += 1;
    if (pv.visitorId) {
      stat.uniqueVisitors.add(pv.visitorId);
    }
    stat.lastViewed = pv.timestamp;
  });

  return Array.from(stats.values())
    .map((stat) => ({
      pathname: stat.pathname,
      views: stat.count,
      uniqueVisitors: stat.uniqueVisitors.size,
      lastViewed: stat.lastViewed
    }))
    .sort((a, b) => b.views - a.views);
}

export function getVisitorStats(pageViews) {
  const visitors = new Map();

  pageViews.forEach((pv) => {
    const visitorId = String(pv.visitorId || "");
    if (!visitorId) return;

    if (!visitors.has(visitorId)) {
      visitors.set(visitorId, {
        visitorId,
        ip: pv.ip,
        userAgent: pv.userAgent,
        pages: new Set(),
        views: 0,
        firstSeen: pv.timestamp,
        lastSeen: pv.timestamp
      });
    }

    const visitor = visitors.get(visitorId);
    visitor.pages.add(pv.pathname);
    visitor.views += 1;
    visitor.lastSeen = pv.timestamp;
  });

  return Array.from(visitors.values())
    .map((visitor) => ({
      visitorId: visitor.visitorId,
      ip: visitor.ip,
      userAgent: visitor.userAgent,
      pages: Array.from(visitor.pages),
      views: visitor.views,
      firstSeen: visitor.firstSeen,
      lastSeen: visitor.lastSeen
    }))
    .sort((a, b) => b.views - a.views);
}

export function getAnalyticsSummary(pageViews) {
  const now = new Date();
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const last1h = new Date(now.getTime() - 60 * 60 * 1000);
  const last5m = new Date(now.getTime() - 5 * 60 * 1000);

  let views24h = 0;
  let views1h = 0;
  let views5m = 0;
  const uniqueVisitors24h = new Set();
  const uniqueVisitors5m = new Set();

  pageViews.forEach((pv) => {
    try {
      const pvTime = new Date(pv.timestamp);
      if (pvTime > last24h) {
        views24h += 1;
        uniqueVisitors24h.add(pv.visitorId);
      }
      if (pvTime > last1h) {
        views1h += 1;
      }
      if (pvTime > last5m) {
        views5m += 1;
        uniqueVisitors5m.add(pv.visitorId);
      }
    } catch {
      // Ignore invalid entries
    }
  });

  return {
    total: pageViews.length,
    views24h,
    views1h,
    views5m,
    activeNow: uniqueVisitors5m.size,
    uniqueVisitors24h: uniqueVisitors24h.size,
    lastUpdated: new Date().toISOString()
  };
}
