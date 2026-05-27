import { NextResponse } from "next/server";
import { getOtpCepatCountries } from "@/lib/otpcepat";
import { getJasaOtpCountries } from "@/lib/jasaotp";
import { getOceanMainCountries } from "@/lib/oceansim-main";
import { getRuangOtpIndoCountries } from "@/lib/ruangotp-indo";
import { getRumahOtpCountries } from "@/lib/rumahotp";
import { getJasaOtpV1Countries } from "@/lib/jasaotp-v1";
import { getNoktelCountries } from "@/lib/noktel";
import { getOtpinstanCountries } from "@/lib/otpinstan";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { resolveNokosServer } from "@/lib/nokos-server";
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

  const { searchParams } = new URL(request.url);
  const serviceId = String(searchParams.get("serviceId") || "").trim();
  const requestedServerId = String(searchParams.get("serverId") || "").trim();
  const server = resolveNokosServer(requestedServerId, auth.siteSettings);

  if (!server) {
    return NextResponse.json({ message: "Server tidak valid atau sedang dinonaktifkan." }, { status: 400 });
  }

  try {
    let countries = [];
    if (server.key === "otpcepat") {
      countries = await getOtpCepatCountries();
    } else if (server.key === "ruangotpindo") {
      countries = serviceId ? await getRuangOtpIndoCountries(serviceId) : [];
    } else if (server.key === "rumahotp") {
      countries = serviceId ? await getRumahOtpCountries(serviceId) : [];
    } else if (server.key === "jasaotp") {
      countries = await getJasaOtpCountries();
    } else if (server.key === "oceansim") {
      countries = await getOceanMainCountries();
    } else if (server.key === "jasaotpv1") {
      countries = await getJasaOtpV1Countries();
    } else if (server.key === "noktel") {
      countries = serviceId ? await getNoktelCountries(serviceId) : [];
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
