import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { getOtpCepatCountries } from "@/lib/otpcepat";
import { getJasaOtpCountries } from "@/lib/jasaotp";
import { getOceanMainCountries } from "@/lib/oceansim-main";
import { getRuangOtpCountries } from "@/lib/ruangotp";
import { getRumahOtpCountries } from "@/lib/rumahotp";
import { getJasaOtpV1Countries } from "@/lib/jasaotp-v1";
import { getNoktelCountries } from "@/lib/noktel";
import { getOtpinstanCountries } from "@/lib/otpinstan";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { resolveNokosServer } from "@/lib/nokos-server";
import { getSiteSettingsFromDb } from "@/lib/site-settings";

export async function GET(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const serviceId = String(searchParams.get("serviceId") || "").trim();
  const requestedServerId = String(searchParams.get("serverId") || "").trim();
  const db = await readDb();
  const maintenanceResponse = getMaintenanceResponse(db, user);
  if (maintenanceResponse) {
    return maintenanceResponse;
  }

  const siteSettings = getSiteSettingsFromDb(db);
  const server = resolveNokosServer(requestedServerId, siteSettings);

  if (!server) {
    return NextResponse.json({ message: "Server tidak valid atau sedang dinonaktifkan." }, { status: 400 });
  }

  try {
    let countries = [];
    if (server.key === "otpcepat") {
      countries = await getOtpCepatCountries();
    } else if (server.key === "ruangotp") {
      if (!serviceId) {
        return NextResponse.json({ countries: [], server });
      }
      countries = await getRuangOtpCountries(serviceId);
    } else if (server.key === "rumahotp") {
      if (!serviceId) {
        return NextResponse.json({ countries: [], server });
      }
      countries = await getRumahOtpCountries(serviceId);
    } else if (server.key === "jasaotp") {
      countries = await getJasaOtpCountries();
    } else if (server.key === "oceansim") {
      countries = await getOceanMainCountries();
    } else if (server.key === "jasaotpv1") {
      countries = await getJasaOtpV1Countries();
    } else if (server.key === "noktel") {
      countries = await getNoktelCountries(serviceId);
    } else if (server.key === "otpinstan") {
      countries = await getOtpinstanCountries();
    } else {
      return NextResponse.json({ message: "Server ini belum didukung." }, { status: 400 });
    }

    return NextResponse.json({ countries, server });
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || server.key,
        message: error?.message || "Gagal mengambil daftar negara."
      },
      { status: error?.status || 502 }
    );
  }
}
