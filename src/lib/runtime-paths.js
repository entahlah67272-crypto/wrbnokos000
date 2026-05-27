import "server-only";
// Using 'node:path' prefix tells Turbopack this is a Node.js built-in,
// preventing it from performing static file-pattern analysis on path.join calls.
import nodePath from "node:path";

function normalizeRootCandidate(value) {
  const normalized = String(value || "").trim();
  return normalized ? nodePath.resolve(normalized) : "";
}

function getRuntimeRootDir() {
  return (
    normalizeRootCandidate(process.env.APP_ROOT_DIR) ||
    normalizeRootCandidate(process.env.PROJECT_ROOT_DIR) ||
    ""
  );
}

// Use Array.join + nodePath.normalize instead of nodePath.join(...spread)
// to prevent Turbopack from tracing a broad dynamic file pattern.
function buildPath(base, ...parts) {
  const all = [base, ...parts].filter(Boolean);
  return nodePath.normalize(all.join(nodePath.sep));
}

export function resolveDataPath(...segments) {
  const root = getRuntimeRootDir() || process.cwd();
  return buildPath(root, "data", ...segments);
}

export function resolvePublicUploadsPath(...segments) {
  const root = getRuntimeRootDir() || process.cwd();
  return buildPath(root, "public", "uploads", ...segments);
}

export function resolvePublicProfilePath(...segments) {
  const root = getRuntimeRootDir() || process.cwd();
  return buildPath(root, "public", "profile", ...segments);
}
