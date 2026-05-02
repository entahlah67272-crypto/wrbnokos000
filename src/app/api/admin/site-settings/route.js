import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { getSiteSettingsFromDb, normalizeSiteSettings } from "@/lib/site-settings";
import { resolvePublicUploadsPath } from "@/lib/runtime-paths";

const UPLOAD_DIR = resolvePublicUploadsPath("branding");
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
  "Surrogate-Control": "no-store"
};

function jsonNoStore(payload, init = {}) {
  return NextResponse.json(payload, {
    ...init,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init.headers || {})
    }
  });
}

function forbiddenResponse() {
  return jsonNoStore({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

function getFileExtension(file) {
  const mime = String(file?.type || "").toLowerCase();
  if (mime === "image/png") {
    return "png";
  }
  if (mime === "image/jpeg") {
    return "jpg";
  }
  if (mime === "image/webp") {
    return "webp";
  }
  if (mime === "image/gif") {
    return "gif";
  }
  if (mime === "image/x-icon" || mime === "image/vnd.microsoft.icon") {
    return "ico";
  }

  const name = String(file?.name || "");
  const extension = name.includes(".") ? name.split(".").pop()?.toLowerCase() : "";
  return extension || "";
}

async function saveAsset(file, prefix) {
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function" || !file.size) {
    return "";
  }

  const extension = getFileExtension(file);
  if (!["png", "jpg", "jpeg", "webp", "gif", "ico"].includes(extension)) {
    throw new Error("Format file gambar tidak didukung.");
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const fileName = `${prefix}-${Date.now()}.${extension === "jpeg" ? "jpg" : extension}`;
  const filePath = path.join(UPLOAD_DIR, fileName);
  const buffer = Buffer.from(await file.arrayBuffer());

  await fs.writeFile(filePath, buffer);
  return `/uploads/branding/${fileName}`;
}

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return jsonNoStore({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  const db = await readDb();
  return jsonNoStore({
    siteSettings: getSiteSettingsFromDb(db)
  });
}

export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return jsonNoStore({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonNoStore({ message: "Form pengaturan website tidak valid." }, { status: 400 });
  }

  const currentDb = await readDb();
  const currentSettings = getSiteSettingsFromDb(currentDb);
  const rawServerStatus = String(formData.get("nokosServerStatus") || "").trim();
  let parsedServerStatus = currentSettings.nokosServerStatus || {};
  if (rawServerStatus) {
    try {
      const nextValue = JSON.parse(rawServerStatus);
      if (nextValue && typeof nextValue === "object" && !Array.isArray(nextValue)) {
        parsedServerStatus = nextValue;
      }
    } catch {
      return jsonNoStore({ message: "Konfigurasi status server tidak valid." }, { status: 400 });
    }
  }

  const rawPaymentFees = String(formData.get("paymentFees") || "").trim();
  let parsedPaymentFees = currentSettings.paymentFees || {};
  if (rawPaymentFees) {
    try {
      const nextValue = JSON.parse(rawPaymentFees);
      if (nextValue && typeof nextValue === "object" && !Array.isArray(nextValue)) {
        parsedPaymentFees = nextValue;
      }
    } catch {
      return jsonNoStore({ message: "Konfigurasi biaya admin tidak valid." }, { status: 400 });
    }
  }

  let faviconUrl = currentSettings.faviconUrl;
  let logoUrl = currentSettings.logoUrl;
  let ogImageUrl = currentSettings.ogImageUrl;

  try {
    const uploadedFavicon = await saveAsset(formData.get("favicon"), "site-favicon");
    if (uploadedFavicon) {
      faviconUrl = uploadedFavicon;
    }

    const uploadedLogo = await saveAsset(formData.get("logo"), "site-logo");
    if (uploadedLogo) {
      logoUrl = uploadedLogo;
    }

    const uploadedOgImage = await saveAsset(formData.get("ogImage"), "site-og");
    if (uploadedOgImage) {
      ogImageUrl = uploadedOgImage;
    }
  } catch (error) {
    return jsonNoStore({ message: error?.message || "Gagal mengunggah aset website." }, { status: 400 });
  }

  const nextSettings = normalizeSiteSettings({
    language: formData.get("language"),
    siteName: formData.get("siteName"),
    defaultTitle: formData.get("defaultTitle"),
    titleSuffix: formData.get("titleSuffix"),
    metaDescription: formData.get("metaDescription"),
    metaKeywords: formData.get("metaKeywords"),
    metaAuthor: formData.get("metaAuthor"),
    themeColor: formData.get("themeColor"),
    themeRadius: formData.get("themeRadius"),
    themeShadow: formData.get("themeShadow"),
    telegramUsername: formData.get("telegramUsername"),
    robots: formData.get("robots"),
    ogTitle: formData.get("ogTitle"),
    ogDescription: formData.get("ogDescription"),
    maintenanceEnabled: formData.get("maintenanceEnabled"),
    maintenanceMessage: formData.get("maintenanceMessage"),
    referralBonusAmount: formData.get("referralBonusAmount"),
    nokosServerStatus: parsedServerStatus,
    paymentFees: parsedPaymentFees,
    faviconUrl,
    logoUrl,
    ogImageUrl,
    telegramNotificationTargets: formData.get("telegramNotificationTargets") || currentSettings.telegramNotificationTargets,
    updatedAt: new Date().toISOString()
  });

  const result = await updateDb((db) => {
    db.siteSettings = nextSettings;
    return {
      siteSettings: getSiteSettingsFromDb(db)
    };
  });

  return jsonNoStore({
    message: "Pengaturan website berhasil disimpan.",
    siteSettings: result.siteSettings
  });
}
