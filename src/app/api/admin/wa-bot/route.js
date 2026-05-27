import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getStatus, logoutBot, sendWAMessage, startWABot } from "@/lib/wa-bot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0"
};

function json(payload, init = {}) {
  return NextResponse.json(payload, {
    ...init,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init.headers || {})
    }
  });
}

async function requireAdmin() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return { error: json({ message: "Belum login." }, { status: 401 }) };
  }

  if (currentUser.role !== "admin") {
    return { error: json({ message: "Akses admin dibutuhkan." }, { status: 403 }) };
  }

  return { currentUser };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) {
    return auth.error;
  }

  return json({
    waBot: getStatus()
  });
}

export async function POST(request) {
  const auth = await requireAdmin();
  if (auth.error) {
    return auth.error;
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const action = String(body.action || "").trim().toLowerCase();

  try {
    if (action === "start") {
      await startWABot(true);
      return json({
        message: "wa bot sedang disiapkan. Silakan scan QR atau masukkan kode pairing jika menggunakan metode pairing.",
        waBot: getStatus()
      });
    }

    if (action === "logout") {
      await logoutBot();
      return json({
        message: "Session wa bot sudah dihapus.",
        waBot: getStatus()
      });
    }

    if (action === "send-test") {
      const target = String(body.target || "").trim();
      const message = String(body.message || "").trim();
      if (!target || !message) {
        return json({ message: "Nomor tujuan dan pesan wajib diisi." }, { status: 400 });
      }

      const success = await sendWAMessage(target, message, {
        isAIMessage: false,
        retries: 2
      });

      return json(
        {
          message: success ? "Pesan test berhasil dikirim." : "Pesan test gagal dikirim. Pastikan bot sudah connected dan nomor valid.",
          success,
          waBot: getStatus()
        },
        { status: success ? 200 : 400 }
      );
    }

    return json({ message: "Action WA Bot tidak dikenal." }, { status: 400 });
  } catch (error) {
    return json(
      {
        message: error?.message || "WA Bot gagal diproses.",
        waBot: getStatus()
      },
      { status: 500 }
    );
  }
}
