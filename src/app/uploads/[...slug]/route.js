import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { resolvePublicUploadsPath } from "@/lib/runtime-paths";

export async function GET(request, { params }) {
  try {
    const slug = (await params)?.slug || [];
    
    if (!slug || slug.length === 0) {
      return NextResponse.json({ message: "Invalid path", status: 400 }, { status: 400 });
    }

    const publicUploads = resolvePublicUploadsPath();
    const targetPath = path.normalize(path.join(publicUploads, ...slug));

    // Security check: ensure target path is inside public/uploads directory
    if (!targetPath.startsWith(path.normalize(publicUploads))) {
      return NextResponse.json({ message: "Access Denied", status: 403 }, { status: 403 });
    }

    const fileBuffer = await fs.readFile(targetPath);
    
    const ext = path.extname(targetPath).toLowerCase();
    let mimeType = "application/octet-stream";
    if (ext === ".jpg" || ext === ".jpeg") mimeType = "image/jpeg";
    else if (ext === ".png") mimeType = "image/png";
    else if (ext === ".gif") mimeType = "image/gif";
    else if (ext === ".webp") mimeType = "image/webp";

    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800"
      }
    });
  } catch (error) {
    if (error?.code === "ENOENT") {
      return NextResponse.json({ message: "File not found", status: 404 }, { status: 404 });
    }
    if (error?.code === "EACCES") {
      return NextResponse.json({ message: "Service Unavailable", status: 503 }, { status: 503 });
    }
    return NextResponse.json({ message: "Internal server error", status: 500 }, { status: 500 });
  }
}
