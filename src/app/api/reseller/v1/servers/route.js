import { NextResponse } from "next/server";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { getNokosServerOptions } from "@/lib/nokos-server";
import { requireResellerApiAuth } from "@/lib/reseller-api";

export async function GET(request) {
  const auth = await requireResellerApiAuth(request);
  if (auth.error) {
    return auth.error;
  }

  const maintenanceResponse = getMaintenanceResponse(auth.db, auth.userRecord);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  const servers = getNokosServerOptions(auth.siteSettings);
  return NextResponse.json({
    servers
  });
}
