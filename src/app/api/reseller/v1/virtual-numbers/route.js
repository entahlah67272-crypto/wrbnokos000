import { NextResponse } from "next/server";
import { getMaintenanceResponse } from "@/lib/maintenance";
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

  const virtualNumbers = (Array.isArray(auth.db.virtualNumbers) ? auth.db.virtualNumbers : [])
    .filter((item) => item && item.active)
    .sort((a, b) => (Number(a?.price) || 0) - (Number(b?.price) || 0));

  return NextResponse.json({
    virtualNumbers
  });
}
