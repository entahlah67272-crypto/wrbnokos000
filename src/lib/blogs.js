import { generateId } from "@/lib/security";

const MAX_TITLE_LENGTH = 160;
const MAX_DESCRIPTION_LENGTH = 320;
const MAX_CONTENT_LENGTH = 20_000;
const MAX_KEYWORD_LENGTH = 64;
const MAX_KEYWORD_COUNT = 16;
const DEFAULT_EXCERPT_LENGTH = 160;
export const BLOG_BRAND_PREFIX = "ARYANOKOS-";

function stripHtml(value) {
  return String(value || "").replace(/<[^>]*>/g, " ");
}

function normalizeSingleLine(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeMultiline(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeKeyword(value) {
  return normalizeSingleLine(stripHtml(value))
    .replace(/[,"'`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_KEYWORD_LENGTH);
}

function toValidIsoDate(value, fallback = "") {
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }

  return fallback || new Date().toISOString();
}

function normalizeSlug(value) {
  return normalizeSingleLine(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeBlogImageUrl(value) {
  const source = String(value || "").trim();
  if (!source) {
    return "";
  }

  if (source.startsWith("//")) {
    return `https:${source}`;
  }

  if (source.startsWith("http://") || source.startsWith("https://")) {
    return source;
  }

  const normalized = source.replace(/^\/+/, "");
  return normalized ? `/${normalized}` : "";
}

export function parseBlogKeywords(value) {
  const source = Array.isArray(value) ? value.join(",") : String(value || "");
  const normalized = source
    .split(/[,\n;]+/)
    .map((item) => normalizeKeyword(item))
    .filter(Boolean);

  return Array.from(new Set(normalized)).slice(0, MAX_KEYWORD_COUNT);
}

export function ensureBlogBrandKeyword(keywords) {
  const existing = parseBlogKeywords(keywords);
  const hasBrandKeyword = existing.some((item) => item.toLowerCase() === "aryanokos");
  if (hasBrandKeyword) {
    return existing;
  }

  return ["ARYANOKOS", ...existing].slice(0, MAX_KEYWORD_COUNT);
}

export function withBlogBrandPrefix(value) {
  const title = normalizeSingleLine(stripHtml(value));
  if (!title) {
    return BLOG_BRAND_PREFIX.replace(/-+$/g, "");
  }

  const normalizedUpper = title.toUpperCase();
  if (normalizedUpper.startsWith(BLOG_BRAND_PREFIX.toUpperCase())) {
    return title;
  }

  return `${BLOG_BRAND_PREFIX}${title}`;
}

export function slugifyBlogTitle(value) {
  const base = normalizeSingleLine(stripHtml(value))
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");

  return base || "artikel";
}

export function createUniqueBlogSlug(title, existingSlugs = []) {
  const existingList = Array.isArray(existingSlugs)
    ? existingSlugs
    : existingSlugs && typeof existingSlugs[Symbol.iterator] === "function"
      ? Array.from(existingSlugs)
      : [];
  const usedSlugs = new Set(existingList.map((value) => normalizeSlug(value)).filter(Boolean));

  const base = slugifyBlogTitle(title);
  if (!usedSlugs.has(base)) {
    return base;
  }

  let suffix = 2;
  let candidate = `${base}-${suffix}`;
  while (usedSlugs.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }

  return candidate;
}

export function normalizeBlogRecord(value, options = {}) {
  const now = options.now || new Date().toISOString();
  const rawTitle = normalizeSingleLine(stripHtml(value?.title)).slice(0, MAX_TITLE_LENGTH);
  const rawDescription = normalizeSingleLine(stripHtml(value?.description)).slice(0, MAX_DESCRIPTION_LENGTH);
  const rawContent = normalizeMultiline(stripHtml(value?.content)).slice(0, MAX_CONTENT_LENGTH);
  const createdAt = toValidIsoDate(value?.createdAt, now);
  const updatedAt = toValidIsoDate(value?.updatedAt, createdAt);
  const autoDescription = rawDescription || normalizeSingleLine(rawContent).slice(0, MAX_DESCRIPTION_LENGTH);
  const normalizedKeywords = ensureBlogBrandKeyword(value?.keywords);

  return {
    id: String(value?.id || generateId("blog")).trim(),
    slug: normalizeSlug(value?.slug) || slugifyBlogTitle(rawTitle || autoDescription),
    title: rawTitle,
    description: autoDescription,
    content: rawContent,
    keywords: normalizedKeywords,
    imageUrl: normalizeBlogImageUrl(value?.imageUrl),
    createdBy: String(value?.createdBy || "").trim(),
    createdAt,
    updatedAt
  };
}

export function normalizeBlogCollection(value) {
  const source = Array.isArray(value) ? value : [];
  const normalized = source
    .map((item) => normalizeBlogRecord(item))
    .filter((item) => item.title && item.slug && (item.description || item.content));

  const usedSlugs = new Set();
  return normalized.map((item) => {
    const slug = createUniqueBlogSlug(item.slug, usedSlugs);
    usedSlugs.add(slug);
    return {
      ...item,
      slug
    };
  });
}

export function sortBlogsNewestFirst(value) {
  const source = Array.isArray(value) ? [...value] : [];
  return source.sort(
    (a, b) =>
      new Date(b?.createdAt || b?.updatedAt || 0).getTime() -
      new Date(a?.createdAt || a?.updatedAt || 0).getTime()
  );
}

export function buildBlogExcerpt(value, maxLength = DEFAULT_EXCERPT_LENGTH) {
  const source = normalizeSingleLine(value?.description || value?.content || "");
  if (source.length <= maxLength) {
    return source;
  }

  return `${source.slice(0, maxLength).trimEnd()}...`;
}
