import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getAuthContext, sanitizeUser } from "@/lib/auth";
import { resolveManagedAvatarPath } from "@/lib/avatar-storage";
import { updateDb } from "@/lib/db";
import { uploadToAssetServer } from "@/lib/assets";
import { resolvePublicUploadsPath } from "@/lib/runtime-paths";

const PROFILE_UPLOAD_DIR = resolvePublicUploadsPath("profiles");
const MAX_AVATAR_FILE_SIZE = 2 * 1024 * 1024;

function getFileExtension(file) {
  const mime = String(file?.type || "").toLowerCase();
  if (mime === "image/png") return "png";
  if (mime === "image/jpeg" || mime === "image/jpg" || mime === "image/pjpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";

  // Fallback to name
  const name = String(file?.name || "");
  const extension = name.split(".").pop()?.toLowerCase();
  
  if (extension === "jpeg") return "jpg";
  return extension || "";
}

async function saveAvatar(file, userId) {
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function" || !file.size) {
    throw new Error("File foto profil wajib dipilih.");
  }

  const fileSize = Math.floor(Number(file.size) || 0);
  console.log("[AvatarAPI] Saving avatar for user:", userId, "Size:", fileSize, "Type:", file.type);
  
  if (fileSize <= 0) {
    throw new Error("File foto profil tidak valid.");
  }

  if (fileSize > MAX_AVATAR_FILE_SIZE) {
    throw new Error("Ukuran foto profil maksimal 2MB.");
  }

  const extension = getFileExtension(file);
  if (!["png", "jpg", "jpeg", "webp", "gif"].includes(extension)) {
    throw new Error("Format foto profil tidak didukung.");
  }

  await fs.mkdir(PROFILE_UPLOAD_DIR, { recursive: true });
  const normalizedExtension = extension === "jpeg" ? "jpg" : extension;
  const fileName = `${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${normalizedExtension}`;
  const filePath = path.join(PROFILE_UPLOAD_DIR, fileName);
  
  console.log("[AvatarAPI] Writing file to:", filePath);
  
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(filePath, buffer);
  
  const relativeUrl = `/uploads/profiles/${fileName}`;
  console.log("[AvatarAPI] Successfully saved locally. Relative URL:", relativeUrl);
  return relativeUrl;
}

async function handleAvatarUpload(file, userId) {
  // Try remote upload first if configured
  if (process.env.ASSET_API_KEY) {
    console.log("[AvatarAPI] Attempting remote upload for user:", userId);
    const remoteResult = await uploadToAssetServer(file, "profiles");
    if (remoteResult.success) {
      console.log("[AvatarAPI] Remote upload successful:", remoteResult.url);
      return remoteResult.url;
    }
    console.error("[AvatarAPI] Remote upload failed, falling back to local:", remoteResult.error);
  }

  // Fallback to local storage
  return await saveAvatar(file, userId);
}

export async function POST(request) {
  const auth = await getAuthContext();
  if (auth.isSuspended) {
    return NextResponse.json({ message: "Akun kamu sedang disuspend admin." }, { status: 403 });
  }

  if (!auth.user) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ message: "Form upload foto profil tidak valid." }, { status: 400 });
  }

  const avatarFile = formData.get("avatar");
  let nextAvatarUrl = "";
  try {
    nextAvatarUrl = await handleAvatarUpload(avatarFile, auth.user.id);
  } catch (error) {
    return NextResponse.json({ message: error?.message || "Gagal upload foto profil." }, { status: 400 });
  }

  const result = await updateDb((db) => {
    const user = db.users.find((item) => item.id === auth.user.id);
    if (!user) {
      return { error: "User tidak ditemukan.", status: 404 };
    }

    const previousAvatarUrl = String(user.avatarUrl || "");
    user.avatarUrl = nextAvatarUrl;
    user.updatedAt = new Date().toISOString();

    return {
      user: sanitizeUser(user),
      previousAvatarUrl
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  if (result.previousAvatarUrl && result.previousAvatarUrl !== result.user.avatarUrl) {
    const oldFilePath = resolveManagedAvatarPath(result.previousAvatarUrl);
    if (oldFilePath) {
      try {
        await fs.unlink(oldFilePath);
      } catch {
        // Ignore cleanup error.
      }
    }
  }

  return NextResponse.json({
    message: "Foto profil berhasil diperbarui.",
    user: result.user
  });
}

function shouldShowErrorPage(request) {
  const accept = String(request.headers.get("accept") || "").toLowerCase();
  return accept.includes("text/html");
}

export async function GET(request) {
  if (shouldShowErrorPage(request)) {
    return NextResponse.rewrite(new URL("/405", request.url), { status: 405 });
  }
  return NextResponse.json({ message: "Metode GET tidak diijinkan." }, { status: 405 });
}

export async function PUT(request) {
  if (shouldShowErrorPage(request)) {
    return NextResponse.rewrite(new URL("/405", request.url), { status: 405 });
  }
  return NextResponse.json({ message: "Metode PUT tidak diijinkan." }, { status: 405 });
}

export async function DELETE(request) {
  if (shouldShowErrorPage(request)) {
    return NextResponse.rewrite(new URL("/405", request.url), { status: 405 });
  }
  return NextResponse.json({ message: "Metode DELETE tidak diijinkan." }, { status: 405 });
}
