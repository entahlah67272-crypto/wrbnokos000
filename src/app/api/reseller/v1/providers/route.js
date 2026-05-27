import { NextResponse } from "next/server";
import { getOtpCepatOperators } from "@/lib/otpcepat";
import { getJasaOtpProviders } from "@/lib/jasaotp";
import { getOceanMainProviders } from "@/lib/oceansim-main";
import { getRuangOtpOperators } from "@/lib/ruangotp";
import { getRumahOtpProviders } from "@/lib/rumahotp";
import { getJasaOtpV1Operators } from "@/lib/jasaotp-v1";
import { getNoktelProviders } from "@/lib/noktel";
import { getOtpinstanOperators } from "@/lib/otpinstan";
import { getMaintenanceResponse } from "@/lib/maintenance";
import { resolveNokosServer } from "@/lib/nokos-server";
import { requireResellerApiAuth } from "@/lib/reseller-api";

function getAnyProviderFallback() {
  return [
    {
      id: "any",
      operatorId: "any",
      name: "any",
      image: ""
    }
  ];
}

function shouldFallbackToAnyProvider(error) {
  const status = Number(error?.status || 0);
  const message = String(error?.message || "").toLowerCase();

  if (message.includes("operators") || message.includes("layanan") || status === 400 || status === 404) {
    return true;
  }

  return false;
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
  const country = String(searchParams.get("country") || "").trim();
  const providerId = String(searchParams.get("providerId") || "").trim();
  const countryId = String(searchParams.get("countryId") || "").trim();
  const service = String(searchParams.get("service") || "").trim();
  const requestedServerId = String(searchParams.get("serverId") || "").trim();
  const server = resolveNokosServer(requestedServerId, auth.siteSettings);

  if (!server) {
    return NextResponse.json({ message: "Server tidak valid atau sedang dinonaktifkan." }, { status: 400 });
  }

  try {
    let providers = [];
    if (server.key === "otpcepat") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }
      providers = await getOtpCepatOperators(countryId);
    } else if (server.key === "rumahotp") {
      if (!country) {
        return NextResponse.json({ message: "Country wajib diisi." }, { status: 400 });
      }

      if (!providerId) {
        return NextResponse.json({ message: "Provider id wajib diisi." }, { status: 400 });
      }

      providers = await getRumahOtpProviders(country, providerId);
    } else if (server.key === "ruangotp") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }

      if (!providerId) {
        return NextResponse.json({ message: "Provider id wajib diisi." }, { status: 400 });
      }

      providers = await getRuangOtpOperators(countryId, providerId);
    } else if (server.key === "jasaotp") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }

      try {
        providers = await getJasaOtpProviders(countryId);
      } catch (error) {
        if (!shouldFallbackToAnyProvider(error)) {
          throw error;
        }
        providers = getAnyProviderFallback();
      }
    } else if (server.key === "oceansim") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }

      try {
        providers = await getOceanMainProviders(countryId);
      } catch (error) {
        if (!shouldFallbackToAnyProvider(error)) {
          throw error;
        }
        providers = getAnyProviderFallback();
      }
    } else if (server.key === "jasaotpv1") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }

      try {
        providers = await getJasaOtpV1Operators(countryId);
      } catch (error) {
        if (!shouldFallbackToAnyProvider(error)) {
          throw error;
        }
        providers = getAnyProviderFallback();
      }
    } else if (server.key === "noktel") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }
      providers = await getNoktelProviders(countryId);
    } else if (server.key === "otpinstan") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }
      if (!service) {
        return NextResponse.json({ message: "Layanan wajib diisi." }, { status: 400 });
      }
      providers = await getOtpinstanOperators(countryId, service);
    } else {
      return NextResponse.json({ message: "Server ini belum didukung." }, { status: 400 });
    }

    return NextResponse.json({ providers, server });
  } catch (error) {
    return NextResponse.json(
      {
        source: error?.source || server.key,
        message: error?.message || "Gagal mengambil daftar operator."
      },
      { status: error?.status || 502 }
    );
  }
}
