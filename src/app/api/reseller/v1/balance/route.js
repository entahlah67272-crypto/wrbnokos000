import { NextResponse } from "next/server";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { requireResellerApiAuth } from "@/lib/reseller-api";
import { toPositiveInteger } from "@/lib/reseller-purchase-core";

export async function GET(request) {
  const auth = await requireResellerApiAuth(request);
  if (auth.error) {
    return auth.error;
  }

  const maintenanceResponse = getMaintenanceResponse(auth.db, auth.userRecord);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  return NextResponse.json({
    userId: auth.userRecord.id,
    name: auth.userRecord.name,
    role: auth.userRecord.role,
    balance: toPositiveInteger(auth.userRecord.balance),
    currency: "IDR"
  });
}
