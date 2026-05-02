/**
 * Utility for interacting with assets.aryanokos.com
 */

const ASSET_SERVER_URL = process.env.NEXT_PUBLIC_ASSET_SERVER_URL || "https://assets.aryanokos.com";
const ASSET_API_KEY = process.env.ASSET_API_KEY || ""; // Should be in .env (server-side only)

/**
 * Normalizes a URL to point to the asset server if it's a relative path or local path
 */
export function getAssetUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  
  // Ensure path starts with /
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  
  // If we are in development and asset server is not configured, we might use local
  if (process.env.NODE_ENV === "development" && !process.env.NEXT_PUBLIC_ASSET_SERVER_URL) {
    return normalizedPath;
  }

  return `${ASSET_SERVER_URL}${normalizedPath}`;
}

/**
 * Uploads a file to the remote asset server
 * @param {File|Blob} file The file to upload
 * @param {string} category The category (folder) on the asset server (e.g., 'profiles', 'providers')
 * @returns {Promise<{success: boolean, url: string, error?: string}>}
 */
export async function uploadToAssetServer(file, category = "misc") {
  if (!ASSET_API_KEY) {
    console.error("ASSET_API_KEY is not configured. Cannot upload to remote server.");
    return { success: false, error: "Server configuration error" };
  }

  try {
    const formData = new FormData();
    if (file instanceof Blob && !(file instanceof File)) {
        formData.append("file", file, "upload.jpg");
    } else {
        formData.append("file", file);
    }
    formData.append("category", category);

    const response = await fetch(`${ASSET_SERVER_URL}/api/upload`, {
      method: "POST",
      headers: {
        "X-API-Key": ASSET_API_KEY
      },
      body: formData
    });

    if (!response.ok) {
      const errorData = await response.json();
      return { success: false, error: errorData.error || "Upload failed" };
    }

    const data = await response.json();
    return {
      success: true,
      url: data.url,
      path: data.path
    };
  } catch (error) {
    console.error("[AssetServer] Upload Error:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Tells the asset server to download and mirror a remote image
 * @param {string} url The remote image URL
 * @param {string} category The category folder
 * @returns {Promise<{success: boolean, url: string, cached: boolean, error?: string}>}
 */
export async function mirrorToAssetServer(url, category = "mirrors") {
  if (!ASSET_API_KEY) {
    return { success: false, error: "Server configuration error" };
  }

  try {
    const response = await fetch(`${ASSET_SERVER_URL}/api/mirror`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": ASSET_API_KEY
      },
      body: JSON.stringify({ url, category })
    });

    if (!response.ok) {
      const errorData = await response.json();
      return { success: false, error: errorData.error || "Mirroring failed" };
    }

    return await response.json();
  } catch (error) {
    console.error("[AssetServer] Mirror Error:", error);
    return { success: false, error: error.message };
  }
}
