import path from "path";

function normalizeRootCandidate(value) {
  const normalized = String(value || "").trim();
  return normalized ? path.resolve(normalized) : "";
}

function getRuntimeRootDir() {
  return normalizeRootCandidate(process.env.APP_ROOT_DIR) || normalizeRootCandidate(process.env.PROJECT_ROOT_DIR) || "";
}

export function resolveDataPath(...segments) {
  const runtimeRootDir = getRuntimeRootDir();
  if (runtimeRootDir) {
    return path.join(runtimeRootDir, "data", ...segments);
  }

  return path.join(process.cwd(), "data", ...segments);
}

export function resolvePublicUploadsPath(...segments) {
  const runtimeRootDir = getRuntimeRootDir();
  if (runtimeRootDir) {
    return path.join(runtimeRootDir, "public", "uploads", ...segments);
  }

  return path.join(process.cwd(), "public", "uploads", ...segments);
}

export function resolvePublicProfilePath(...segments) {
  const runtimeRootDir = getRuntimeRootDir();
  if (runtimeRootDir) {
    return path.join(runtimeRootDir, "public", "profile", ...segments);
  }

  return path.join(process.cwd(), "public", "profile", ...segments);
}
