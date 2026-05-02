import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb, updateDb } from "@/lib/db";
import { resolvePublicUploadsPath } from "@/lib/runtime-paths";

const POPUP_UPLOAD_DIR = resolvePublicUploadsPath("popups");

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
}

function createEmptyPopup() {
  return {
    title: "",
    content: "",
    imageUrl: "",
    buttonText: "",
    buttonLink: "",
    closeAfter: 0,
    enabled: false,
    updatedAt: ""
  };
}

function toBoolean(value) {
  if (value === true || value === 1) {
    return true;
  }

  const normalized = String(value || "").trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}

function formatPopup(popup) {
  const safePopup = popup && typeof popup === "object" ? popup : createEmptyPopup();
  return {
    title: String(safePopup.title || ""),
    content: String(safePopup.content || ""),
    imageUrl: String(safePopup.imageUrl || ""),
    buttonText: String(safePopup.buttonText || ""),
    buttonLink: String(safePopup.buttonLink || ""),
    closeAfter: Math.max(0, Math.floor(Number(safePopup.closeAfter) || 0)),
    enabled: toBoolean(safePopup.enabled),
    updatedAt: String(safePopup.updatedAt || "")
  };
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

  const name = String(file?.name || "");
  const extension = name.includes(".") ? name.split(".").pop()?.toLowerCase() : "";
  return extension || "";
}

async function savePopupImage(file) {
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function" || !file.size) {
    return "";
  }

  const extension = getFileExtension(file);
  if (!["png", "jpg", "jpeg", "webp", "gif"].includes(extension)) {
    throw new Error("Format gambar popup tidak didukung.");
  }

  await fs.mkdir(POPUP_UPLOAD_DIR, { recursive: true });

  const fileName = `popup-${Date.now()}.${extension === "jpeg" ? "jpg" : extension}`;
  const filePath = path.join(POPUP_UPLOAD_DIR, fileName);
  const buffer = Buffer.from(await file.arrayBuffer());

  await fs.writeFile(filePath, buffer);
  return `/uploads/popups/${fileName}`;
}

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  const db = await readDb();
  return NextResponse.json({
    popup: formatPopup(db.popup)
  });
}

export async function POST(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ message: "Form popup tidak valid." }, { status: 400 });
  }

  const title = String(formData.get("title") || "").trim();
  const content = String(formData.get("content") || "").trim();
  const buttonText = String(formData.get("buttonText") || "").trim();
  const buttonLink = String(formData.get("buttonLink") || "").trim();
  const closeAfter = Math.max(0, Math.floor(Number(formData.get("closeAfter")) || 0));
  const enabled = ["true", "1", "on", "yes"].includes(String(formData.get("enabled") || "").trim().toLowerCase());
  const imageFile = formData.get("image");

  const currentDb = await readDb();
  const currentPopup = formatPopup(currentDb.popup);

  let imageUrl = currentPopup.imageUrl;
  try {
    const uploadedImage = await savePopupImage(imageFile);
    if (uploadedImage) {
      imageUrl = uploadedImage;
    }
  } catch (error) {
    return NextResponse.json({ message: error?.message || "Gagal mengunggah gambar popup." }, { status: 400 });
  }

  const hasContent = Boolean(imageUrl || title || content || buttonText);
  if (enabled && !hasContent) {
    return NextResponse.json({ message: "Isi popup dulu sebelum diaktifkan." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    if (!hasContent) {
      db.popup = null;
    } else {
      db.popup = formatPopup({
        title,
        content,
        imageUrl,
        buttonText,
        buttonLink,
        closeAfter,
        enabled,
        updatedAt: new Date().toISOString()
      });
    }

    return { popup: formatPopup(db.popup) };
  });

  return NextResponse.json({
    message: "Popup berhasil disimpan.",
    popup: result.popup
  });
}
