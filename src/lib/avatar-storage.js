import { promises as fs } from "fs";
import path from "path";
import { getConfiguredSiteUrl } from "@/lib/site-url";
import { resolvePublicProfilePath, resolvePublicUploadsPath } from "@/lib/runtime-paths";

const MANAGED_AVATAR_LOCATIONS = [
  {
    prefix: "/uploads/profiles/",
    directory: resolvePublicUploadsPath("profiles")
  },
  {
    prefix: "/profile/",
    directory: resolvePublicProfilePath()
  }
];

export const LOCAL_PROFILE_AVATAR_DIR = resolvePublicUploadsPath("profiles");

function getManagedAvatarLocation(pathname) {
  return MANAGED_AVATAR_LOCATIONS.find((item) => pathname.startsWith(item.prefix)) || null;
}

function getManagedAvatarPathname(avatarUrl) {
  const normalized = String(avatarUrl || "").trim();
  if (!normalized) {
    return "";
  }

  if (normalized.startsWith("/")) {
    return normalized;
  }

  if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
    try {
      const parsedAvatar = new URL(normalized);
      const configuredSiteUrl = getConfiguredSiteUrl();
      if (configuredSiteUrl) {
        const parsedSite = new URL(configuredSiteUrl);
        if (parsedAvatar.origin === parsedSite.origin) {
          return `${parsedAvatar.pathname}${parsedAvatar.search}${parsedAvatar.hash}`;
        }
      }
    } catch {
      return "";
    }
  }

  return "";
}

export function resolveManagedAvatarPath(avatarUrl) {
  const pathname = getManagedAvatarPathname(avatarUrl);
  const location = getManagedAvatarLocation(pathname);
  if (!location) {
    return "";
  }

  const fileName = pathname.slice(location.prefix.length);
  if (!fileName || fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
    return "";
  }

  return path.join(location.directory, fileName);
}

export async function deleteManagedAvatarFile(avatarUrl) {
  const resolvedPath = resolveManagedAvatarPath(avatarUrl);
  if (!resolvedPath) {
    return false;
  }

  try {
    await fs.unlink(resolvedPath);
    return true;
  } catch {
    return false;
  }
}
