import { NextResponse } from "next/server";
import { mirrorToAssetServer } from "@/lib/assets";

const ALLOWED_DOMAINS = [
  "assets.cindigital.id",
  "www.rumahotp.io",
  "rumahotp.io",
  "flagcdn.com",
  "purecatamphetamine.github.io",
  "api.iconify.design",
  "assets.aryanokos.com"
];

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const imageUrl = searchParams.get("url");

  if (!imageUrl) {
    return new NextResponse("Missing url parameter", { status: 400 });
  }

  try {
    const parsedUrl = new URL(imageUrl);
    const domain = parsedUrl.hostname.toLowerCase();

    // basic check to prevent open proxying of sensitive domains
    const isAllowed = ALLOWED_DOMAINS.some(allowed => domain === allowed || domain.endsWith("." + allowed));
    
    // Also allow if it's a known image hosting pattern if needed, 
    // but for now let's stick to known providers for security.
    if (!isAllowed) {
      // return new NextResponse("Domain not allowed", { status: 403 });
      // If we want to be more flexible but still safe, we could check if it's an image extension
      const isPathImage = /\.(png|jpg|jpeg|gif|webp|ico|svg)$/i.test(parsedUrl.pathname);
      if (!isPathImage) {
        return new NextResponse("Forbidden: Target is not a supported image or domain not allowed", { status: 403 });
      }
    }

    const response = await fetch(imageUrl, {
      next: { revalidate: 3600 } // Cache for 1 hour
    });

    if (!response.ok) {
        return new NextResponse("Failed to fetch image", { status: response.status });
    }

    // Attempt to mirror to asset server in the background (fire and forget for this request)
    // This will gradually populate assets.aryanokos.com with all remote images
    if (process.env.ASSET_API_KEY) {
      mirrorToAssetServer(imageUrl, "mirrors").catch(console.error);
    }

    const contentType = response.headers.get("content-type");
    if (contentType && !contentType.startsWith("image/")) {
       return new NextResponse("Target is not an image", { status: 400 });
    }

    const arrayBuffer = await response.arrayBuffer();
    const headers = new Headers();
    headers.set("Content-Type", contentType || "image/png");
    headers.set("Cache-Control", "public, max-age=31536000, immutable");

    return new NextResponse(arrayBuffer, { headers });
  } catch (error) {
    console.error("[API_IMAGE_PROXY] Error:", error);
    return new NextResponse("Invalid URL or Fetch Error", { status: 400 });
  }
}
