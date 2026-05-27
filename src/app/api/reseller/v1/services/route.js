import { NextResponse } from "next/server";
import { getOtpCepatServices } from "@/lib/otpcepat";
import { getJasaOtpServices } from "@/lib/jasaotp";
import { getOceanMainServices } from "@/lib/oceansim-main";
import { getRuangOtpServices } from "@/lib/ruangotp";
import { getRumahOtpServices } from "@/lib/rumahotp";
import { getJasaOtpV1Services } from "@/lib/jasaotp-v1";
import { getNoktelServices } from "@/lib/noktel";
import { getOtpinstanServices } from "@/lib/otpinstan";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { getNokosServerOptions, resolveNokosServer } from "@/lib/nokos-server";
import { requireResellerApiAuth } from "@/lib/reseller-api";

function jsonWithCache(payload, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "public, max-age=20, stale-while-revalidate=120"
    }
  });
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

  const { searchParams } = new URL(request.url);
  const requestedServerId = String(searchParams.get("serverId") || "").trim();
  const countryId = String(searchParams.get("countryId") || "").trim();
  const server = resolveNokosServer(requestedServerId, auth.siteSettings);

  if (!server) {
    return NextResponse.json(
      {
        message: "Server tidak valid atau sedang dinonaktifkan.",
        servers: getNokosServerOptions(auth.siteSettings)
      },
      { status: 400 }
    );
  }

  try {
    let services = [];
    if (server.key === "otpcepat") {
      services = countryId ? await getOtpCepatServices(countryId) : [];
    } else if (server.key === "ruangotp") {
      services = await getRuangOtpServices();
    } else if (server.key === "rumahotp") {
      services = await getRumahOtpServices();
    } else if (server.key === "jasaotp") {
      services = countryId ? await getJasaOtpServices(countryId) : [];
    } else if (server.key === "oceansim") {
      services = countryId ? await getOceanMainServices(countryId) : [];
    } else if (server.key === "jasaotpv1") {
      services = countryId ? await getJasaOtpV1Services(countryId) : [];
    } else if (server.key === "noktel") {
      services = await getNoktelServices();
    } else if (server.key === "otpinstan") {
      services = await getOtpinstanServices();
    } else {
      return NextResponse.json({ message: "Server ini belum didukung." }, { status: 400 });
    }

    return jsonWithCache({
      services,
      server,
      servers: getNokosServerOptions(auth.siteSettings)
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || server.key,
        message: error?.message || "Gagal mengambil daftar layanan."
      },
      { status: error?.status || 502 }
    );
  }
}
