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
    version: "1.0",
    baseUrl,
    authHeader: {
      name: "x-api-key",
      format: "x-api-key: <YOUR_API_KEY>"
    },
    endpoints: [
      {
        method: "GET",
        path: `${baseUrl}/balance`,
        description: "Cek saldo reseller dan informasi akun (IDR).",
        params: [],
        responseExample: {
          userId: "user_xxx",
          name: "John Doe",
          role: "reseller",
          balance: 50000,
          currency: "IDR"
        }
      },
      {
        method: "GET",
        path: `${baseUrl}/servers`,
        description: "Daftar server nokos yang aktif dan tersedia.",
        params: [],
        responseExample: {
          servers: [{ id: 1, name: "Server 1", active: true }]
        }
      },
      {
        method: "GET",
        path: `${baseUrl}/services?serverId=1&countryId=6`,
        description: "Daftar layanan (aplikasi) yang tersedia per server dan negara.",
        params: [
          { name: "serverId", type: "integer", required: true, description: "ID server dari endpoint /servers" },
          { name: "countryId", type: "integer", required: false, description: "Filter berdasarkan ID negara" }
        ],
        responseExample: {
          services: [{ id: "tg", name: "Telegram", price: 1500 }]
        }
      },
      {
        method: "GET",
        path: `${baseUrl}/countries?serverId=1&serviceId=tg`,
        description: "Daftar negara yang tersedia untuk layanan tertentu pada server.",
        params: [
          { name: "serverId", type: "integer", required: true, description: "ID server dari endpoint /servers" },
          { name: "serviceId", type: "string", required: false, description: "ID layanan, contoh: tg, wa, ig" }
        ],
        responseExample: {
          countries: [{ id: 6, name: "Indonesia", code: "ID" }]
        }
      },
      {
        method: "GET",
        path: `${baseUrl}/providers?serverId=1&countryId=6`,
        description: "Daftar operator/provider nomor virtual per server dan negara.",
        params: [
          { name: "serverId", type: "integer", required: true, description: "ID server dari endpoint /servers" },
          { name: "countryId", type: "integer", required: true, description: "ID negara dari endpoint /countries" }
        ],
        responseExample: {
          providers: [{ id: 1, name: "Telkomsel", operatorId: "tlkm" }]
        }
      },
      {
        method: "GET",
        path: `${baseUrl}/virtual-numbers`,
        description: "Daftar virtual number / order aktif milik akun reseller.",
        params: [],
        responseExample: {
          virtualNumbers: [
            {
              id: "purchase_xxx",
              orderId: "123456",
              number: "+628xxxxxxxxx",
              status: "pending",
              sms: "",
              serviceId: "tg",
              serviceName: "Telegram",
              country: "Indonesia",
              price: 1500
            }
          ]
        }
      },
      {
        method: "POST",
        path: `${baseUrl}/purchase`,
        description: "Buat order nomor virtual baru. Saldo akan otomatis dipotong.",
        params: [
          { name: "serverId", type: "integer", required: true, description: "ID server dari endpoint /servers" },
          { name: "serviceId", type: "string", required: true, description: "ID layanan, contoh: tg, wa, ig" },
          { name: "countryNumberId", type: "integer", required: true, description: "ID negara dari endpoint /countries" },
          { name: "operatorId", type: "string", required: true, description: "ID operator dari endpoint /providers" },
          { name: "providerId", type: "integer", required: false, description: "ID provider (opsional, dari endpoint /providers)" },
          { name: "expectedPrice", type: "integer", required: false, description: "Harga yang diharapkan dalam IDR (opsional, untuk validasi harga)" }
        ],
        bodyExample: {
          serverId: 1,
          serviceId: "tg",
          countryNumberId: 6,
          operatorId: "tlkm",
          providerId: 1,
          expectedPrice: 1500
        },
        responseExample: {
          message: "Order nomor berhasil dibuat.",
          purchase: {
            id: "purchase_xxx",
            orderId: "123456",
            number: "+628xxxxxxxxx",
            status: "pending",
            price: 1500
          },
          balance: 48500
        }
      }
    ]
  });
}
