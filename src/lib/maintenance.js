import { NextResponse } from "next/server";
import { getSiteSettingsFromDb } from "@/lib/site-settings";

const DEFAULT_MAINTENANCE_MESSAGE =
  "Website sedang maintenance sebentar. Silakan coba lagi beberapa menit ke depan.";

export function getMaintenanceState(db) {
  const siteSettings = getSiteSettingsFromDb(db);

  return {
    enabled: Boolean(siteSettings.maintenanceEnabled),
    message: siteSettings.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE,
    siteSettings
  };
}

export function canBypassMaintenanceForUser(user) {
  return String(user?.role || "").trim().toLowerCase() === "admin";
}

export function createMaintenanceResponse(message, extraPayload = {}) {
  return NextResponse.json(
    {
      message: String(message || DEFAULT_MAINTENANCE_MESSAGE),
      maintenance: true,
      ...extraPayload
    },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store, max-age=0"
      }
    }
  );
}

export function getMaintenanceResponse(db, user, extraPayload = {}) {
  const maintenance = getMaintenanceState(db);
  if (!maintenance.enabled || canBypassMaintenanceForUser(user)) {
    return null;
  }

  return createMaintenanceResponse(maintenance.message, extraPayload);
}
