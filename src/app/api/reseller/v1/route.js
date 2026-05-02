import { NextResponse } from "next/server";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { requireResellerApiAuth } from "@/lib/reseller-api";
import { toAbsolutePublicSiteUrl } from "@/lib/site-url";

function buildBaseUrl() {
  return toAbsolutePublicSiteUrl("/api/reseller/v1").replace(/\/+$/, "");
}

export async function GET(request) {
  const auth = await requireResellerApiAuth(request);
  if (auth.error) {
    return auth.error;
  }

  const maintenanceResponse = getMaintenanceResponse(auth.db, auth.userRecord);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  const baseUrl = buildBaseUrl();
  return NextResponse.json({
    message: "Reseller API v1 aktif.",
    baseUrl,
    authHeader: {
      name: "x-api-key",
      format: "x-api-key: <YOUR_API_KEY>"
    },
    endpoints: [
      { method: "GET", path: `${baseUrl}/servers` },
      { method: "GET", path: `${baseUrl}/services?serverId=1&countryId=6` },
      { method: "GET", path: `${baseUrl}/countries?serverId=1&serviceId=tg` },
      { method: "GET", path: `${baseUrl}/providers?serverId=1&countryId=6` },
      { method: "GET", path: `${baseUrl}/virtual-numbers` },
      { method: "GET", path: `${baseUrl}/balance` },
      { method: "POST", path: `${baseUrl}/purchase` }
    ]
  });
}
