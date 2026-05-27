"use client";

import { useEffect } from "react";

const CHECK_INTERVAL_MS = 15_000;

function buildMaintenanceCheckUrl() {
  const url = new URL("/api/site-settings", window.location.origin);
  url.searchParams.set("maintenanceCheck", "1");
  url.searchParams.set("_", String(Date.now()));
  return url.toString();
}

function leaveMaintenancePage() {
  const pathname = String(window.location.pathname || "");
  const isDirect503Page = /(^|\/)503\/?$/.test(pathname);

  if (isDirect503Page) {
    window.location.replace(`/?maintenanceCleared=1&_=${Date.now()}`);
    return;
  }

  window.location.reload();
}

async function readMaintenanceEnabled() {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch(buildMaintenanceCheckUrl(), {
      cache: "no-store",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache, no-store, max-age=0",
        Pragma: "no-cache"
      }
    });

    if (!response.ok) {
      return true;
    }

    const data = await response.json();
    return Boolean(data?.siteSettings?.maintenanceEnabled);
  } catch {
    return true;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export default function MaintenanceAutoReload() {
  useEffect(() => {
    let active = true;
    let checking = false;
    let reloadTriggered = false;

    async function checkMaintenance() {
      if (!active || checking || reloadTriggered) {
        return;
      }

      checking = true;
      try {
        const enabled = await readMaintenanceEnabled();
        if (active && !enabled && !reloadTriggered) {
          reloadTriggered = true;
          leaveMaintenancePage();
        }
      } finally {
        checking = false;
      }
    }

    checkMaintenance();
    const intervalId = window.setInterval(checkMaintenance, CHECK_INTERVAL_MS);

    function handleWake() {
      checkMaintenance();
    }

    window.addEventListener("focus", handleWake);
    document.addEventListener("visibilitychange", handleWake);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleWake);
      document.removeEventListener("visibilitychange", handleWake);
    };
  }, []);

  return null;
}
