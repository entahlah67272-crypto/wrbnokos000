import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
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
import { getSiteSettingsFromDb } from "@/lib/site-settings";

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

function shouldFallbackToAnyProvider(serverKey, error) {
  const status = Number(error?.status || 0);
  const message = String(error?.message || "").toLowerCase();

  if (
    message.includes("operators") ||
    message.includes("layanan") ||
    message.includes("operator") ||
    message.includes("tidak ditemukan") ||
    message.includes("not found") ||
    status === 400 ||
    status === 404
  ) {
    return true;
  }

  return false;
}

export async function GET(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const country = String(searchParams.get("country") || "").trim();
  const providerId = String(searchParams.get("providerId") || "").trim();
  const countryId = String(searchParams.get("countryId") || "").trim();
  const service = String(searchParams.get("service") || "").trim();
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
      if (!country) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }

      if (!providerId) {
        return NextResponse.json({ message: "Provider id wajib diisi." }, { status: 400 });
      }

      providers = await getRuangOtpOperators(country, providerId);
    } else if (server.key === "jasaotp") {
      if (!countryId) {
        return NextResponse.json({ message: "Negara wajib diisi." }, { status: 400 });
      }

      try {
        providers = await getJasaOtpProviders(countryId);
      } catch (error) {
        if (!shouldFallbackToAnyProvider("jasaotp", error)) {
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
        if (!shouldFallbackToAnyProvider("oceansim", error)) {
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
        if (!shouldFallbackToAnyProvider("jasaotpv1", error)) {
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
      try {
        providers = await getOtpinstanOperators(countryId, service);
        // If providers is empty array (api returned no operators), fallback to [any]
        if (!providers.length) {
          providers = getAnyProviderFallback();
        }
      } catch (error) {
        if (!shouldFallbackToAnyProvider("otpinstan", error)) {
          throw error;
        }
        providers = getAnyProviderFallback();
      }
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
