import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { getSiteSettingsFromDb, normalizeSiteSettings, clearSiteSettingsCache } from "@/lib/site-settings";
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

  let updateData = {};
  const contentType = request.headers.get("content-type") || "";
  let formDataInstance = null;
  
  if (contentType.includes("application/json")) {
    try {
      updateData = await request.json();
    } catch {
      return jsonNoStore({ message: "Data JSON tidak valid." }, { status: 400 });
    }
  } else {
    try {
      formDataInstance = await request.formData();
      // Convert formData to object for easier handling
      for (const [key, value] of formDataInstance.entries()) {
        updateData[key] = value;
      }
    } catch {
      return jsonNoStore({ message: "Form pengaturan website tidak valid." }, { status: 400 });
    }
  }

  const currentDb = await readDb();
  const currentSettings = getSiteSettingsFromDb(currentDb);
  
  // Handle complex fields that might be strings in FormData but objects in JSON
  let parsedServerStatus = updateData.nokosServerStatus || currentSettings.nokosServerStatus || {};
  if (typeof parsedServerStatus === "string") {
    try {
      parsedServerStatus = JSON.parse(parsedServerStatus);
    } catch {
      return jsonNoStore({ message: "Konfigurasi status server tidak valid." }, { status: 400 });
    }
  }

  let parsedPaymentFees = updateData.paymentFees || currentSettings.paymentFees || {};
  if (typeof parsedPaymentFees === "string") {
    try {
      parsedPaymentFees = JSON.parse(parsedPaymentFees);
    } catch {
      return jsonNoStore({ message: "Konfigurasi biaya admin tidak valid." }, { status: 400 });
    }
  }

  let faviconUrl = currentSettings.faviconUrl;
  let logoUrl = currentSettings.logoUrl;
  let ogImageUrl = currentSettings.ogImageUrl;

  // Assets are usually only in FormData
  if (formDataInstance) {
    try {
      const uploadedFavicon = await saveAsset(formDataInstance.get("favicon"), "site-favicon");
      if (uploadedFavicon) faviconUrl = uploadedFavicon;

      const uploadedLogo = await saveAsset(formDataInstance.get("logo"), "site-logo");
      if (uploadedLogo) logoUrl = uploadedLogo;

      const uploadedOgImage = await saveAsset(formDataInstance.get("ogImage"), "site-og");
      if (uploadedOgImage) ogImageUrl = uploadedOgImage;
    } catch (error) {
      return jsonNoStore({ message: error?.message || "Gagal mengunggah aset website." }, { status: 400 });
    }
  }

  const nextSettings = normalizeSiteSettings({
    ...currentSettings,
    ...updateData,
    nokosServerStatus: parsedServerStatus,
    paymentFees: parsedPaymentFees,
    faviconUrl,
    logoUrl,
    ogImageUrl,
    updatedAt: new Date().toISOString()
  });

  const result = await updateDb((db) => {
    db.siteSettings = nextSettings;
    return {
      siteSettings: getSiteSettingsFromDb(db)
    };
  });

  // Clear cache after update so GET requests see the new data immediately
  clearSiteSettingsCache();

  return jsonNoStore({
    message: "Pengaturan website berhasil disimpan.",
    siteSettings: result.siteSettings
  });
}
