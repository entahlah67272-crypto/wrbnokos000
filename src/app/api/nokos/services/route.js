import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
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
import { getSiteSettingsFromDb } from "@/lib/site-settings";

function jsonWithCache(payload, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "public, max-age=20, stale-while-revalidate=120"
    }
  });
}

export async function GET(request) {
  const db = await readDb();
  const maintenanceResponse = getMaintenanceResponse(db);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  const siteSettings = getSiteSettingsFromDb(db);
  const { searchParams } = new URL(request.url);
  const requestedServerId = String(searchParams.get("serverId") || "").trim();
  const countryId = String(searchParams.get("countryId") || "").trim();
  const server = resolveNokosServer(requestedServerId, siteSettings);

  if (!server) {
    return NextResponse.json(
      {
        message: "Server tidak valid atau sedang dinonaktifkan.",
        servers: getNokosServerOptions(siteSettings)
      },
      { status: 400 }
    );
  }

  try {
    let services = [];
    if (server.key === "otpcepat") {
      if (!countryId) {
        services = [];
      } else {
        services = await getOtpCepatServices(countryId);
      }
    } else if (server.key === "ruangotp") {
      services = await getRuangOtpServices();
    } else if (server.key === "rumahotp") {
      services = await getRumahOtpServices();
    } else if (server.key === "jasaotp") {
      if (!countryId) {
        services = [];
      } else {
        services = await getJasaOtpServices(countryId);
      }
    } else if (server.key === "oceansim") {
      if (!countryId) {
        services = [];
      } else {
        services = await getOceanMainServices(countryId);
      }
    } else if (server.key === "jasaotpv1") {
      if (!countryId) {
        services = [];
      } else {
        services = await getJasaOtpV1Services(countryId);
      }
    } else if (server.key === "noktel") {
      services = await getNoktelServices();
    } else if (server.key === "otpinstan") {
      services = await getOtpinstanServices();
    } else {
      return NextResponse.json({ message: "Server ini belum didukung." }, { status: 400 });
    }

    return jsonWithCache({ services, server, servers: getNokosServerOptions(siteSettings) });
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
