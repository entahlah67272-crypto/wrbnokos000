"use client";

/**
 * Page View Tracking - Client Side
 */

const STORAGE_KEY = "kv_visitor_id";
const TRACK_INTERVAL_MS = 30000; // Track every 30 seconds
const TRACK_ENDPOINT = "/api/analytics/track";

let visitorId = null;
let trackingInterval = null;
let trackingInitialized = false;
let originalPushState = null;

function canTrackInBrowser() {
  if (typeof window === "undefined") return false;

  const protocol = String(window.location?.protocol || "").toLowerCase();
  return protocol === "http:" || protocol === "https:";
}

function getTrackUrl() {
  if (!canTrackInBrowser()) {
    return TRACK_ENDPOINT;
  }

  try {
    return new URL(TRACK_ENDPOINT, window.location.origin).toString();
  } catch {
    return TRACK_ENDPOINT;
  }
}

function buildTrackingPayload(pathname) {
  return {
    pathname: String(pathname || window.location.pathname).substring(0, 255),
    visitorId: getOrCreateVisitorId()
  };
}

function queueTrackingBeacon(payload) {
  if (typeof navigator === "undefined" || typeof navigator.sendBeacon !== "function") {
    return false;
  }

  try {
    const body = new Blob([JSON.stringify(payload)], {
      type: "application/json"
    });

    return navigator.sendBeacon(getTrackUrl(), body);
  } catch {
    return false;
  }
}

function getOrCreateVisitorId() {
  if (typeof window === "undefined") return null;

  if (visitorId) return visitorId;

  try {
    visitorId = sessionStorage.getItem(STORAGE_KEY);
    if (!visitorId) {
      visitorId = `visitor_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      sessionStorage.setItem(STORAGE_KEY, visitorId);
    }
  } catch {
    visitorId = `visitor_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  return visitorId;
}

async function trackPageView(pathname) {
  if (!canTrackInBrowser()) return;

  const payload = buildTrackingPayload(pathname);
  if (!payload.visitorId) return;

  if (queueTrackingBeacon(payload)) {
    return;
  }

  try {
    await fetch(getTrackUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      credentials: "same-origin",
      keepalive: true,
      cache: "no-store"
    });
  } catch {
    // Analytics is best-effort only. Ignore extension/network failures silently.
  }
}

export function initializeTracking() {
  if (!canTrackInBrowser() || trackingInitialized) return;
  trackingInitialized = true;

  getOrCreateVisitorId();

  // Track initial page view
  trackPageView(window.location.pathname);

  // Track periodic page view (for long-session users)
  if (trackingInterval) clearInterval(trackingInterval);
  trackingInterval = setInterval(() => {
    trackPageView(window.location.pathname);
  }, TRACK_INTERVAL_MS);

  // Track on page navigation
  if (window.history && window.history.pushState) {
    originalPushState = window.history.pushState;
    window.history.pushState = function () {
      originalPushState.apply(this, arguments);
      setTimeout(() => trackPageView(window.location.pathname), 100);
    };
  }

  // Clean up on page unload
  window.addEventListener("beforeunload", () => {
    if (trackingInterval) clearInterval(trackingInterval);
  });
}

export function stopTracking() {
  if (trackingInterval) {
    clearInterval(trackingInterval);
    trackingInterval = null;
  }

  if (typeof window !== "undefined" && originalPushState && window.history?.pushState) {
    window.history.pushState = originalPushState;
  }

  originalPushState = null;
  trackingInitialized = false;
}

export function getVisitorId() {
  return getOrCreateVisitorId();
}
