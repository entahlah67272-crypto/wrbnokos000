import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { getSiteSettingsFromDb, normalizeLanguage } from "@/lib/site-settings";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function getCachedSiteSettings() {
  const db = await readDb();
  return getSiteSettingsFromDb(db, { useCache: true });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const maintenanceCheck = String(searchParams.get("maintenanceCheck") || "").trim() === "1";
    const auth = maintenanceCheck ? { user: null } : await getAuthContext();
    
    const now = Date.now();
    const db = await readDb();
    const siteSettings = getSiteSettingsFromDb(db, { useCache: maintenanceCheck });
    const userLanguage = auth.user?.language ? normalizeLanguage(auth.user.language) : "";

    if (userLanguage) {
      siteSettings.language = userLanguage;
    }

    // Find enabled popup
    let popup = null;
    if (db.popup && db.popup.enabled) {
      popup = db.popup;
    }

    return NextResponse.json(
      {
        siteSettings,
        popup,
        languageSource: userLanguage ? "user" : "site"
      },
      {
        headers: {
          "Cache-Control": maintenanceCheck
            ? "no-store, no-cache, max-age=0, must-revalidate"
            : "no-store, no-cache, private, max-age=0, must-revalidate",
          Pragma: "no-cache",
          Expires: "0",
          "Surrogate-Control": "no-store"
        }
      }
    );
  } catch (error) {
    console.error("[SITE-SETTINGS-API] Error loading settings:", error?.message || String(error));
    // Return default site settings instead of error
    const { getDefaultSiteSettings } = await import("@/lib/site-settings");
    return NextResponse.json(
      {
        siteSettings: getDefaultSiteSettings(),
        popup: null,
        languageSource: "site"
      },
      {
        headers: {
          "Cache-Control": "no-store, private, max-age=0",
          Pragma: "no-cache",
          Expires: "0",
          "Surrogate-Control": "no-store"
        }
      }
    );
  }
}
