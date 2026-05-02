import { promises as fs } from "fs";
import path from "path";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  buildBlogExcerpt,
  createUniqueBlogSlug,
  ensureBlogBrandKeyword,
  normalizeBlogCollection,
  normalizeBlogImageUrl,
  normalizeBlogRecord,
  parseBlogKeywords,
  sortBlogsNewestFirst
} from "@/lib/blogs";
import { readDb, updateDb } from "@/lib/db";
import { resolvePublicUploadsPath } from "@/lib/runtime-paths";

const BLOG_UPLOAD_DIR = resolvePublicUploadsPath("blogs");

function forbiddenResponse() {
  return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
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

  const fileName = String(file?.name || "");
  const extension = fileName.includes(".") ? fileName.split(".").pop()?.toLowerCase() : "";
  return extension || "";
}

async function saveBlogImage(file) {
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function" || !file.size) {
    return "";
  }

  const extension = getFileExtension(file);
  if (!["png", "jpg", "jpeg", "webp", "gif"].includes(extension)) {
    throw new Error("Format gambar blog tidak didukung.");
  }

  await fs.mkdir(BLOG_UPLOAD_DIR, { recursive: true });

  const fileName = `blog-${Date.now()}.${extension === "jpeg" ? "jpg" : extension}`;
  const filePath = path.join(BLOG_UPLOAD_DIR, fileName);
  const buffer = Buffer.from(await file.arrayBuffer());

  await fs.writeFile(filePath, buffer);
  return `/uploads/blogs/${fileName}`;
}

function toAdminBlogItem(blog) {
  return {
    id: blog.id,
    slug: blog.slug,
    title: blog.title,
    description: blog.description || buildBlogExcerpt(blog),
    content: blog.content,
    keywords: ensureBlogBrandKeyword(blog.keywords),
    keywordText: ensureBlogBrandKeyword(blog.keywords).join(", "),
    excerpt: buildBlogExcerpt(blog),
    imageUrl: blog.imageUrl || "",
    createdBy: blog.createdBy || "",
    createdAt: blog.createdAt,
    updatedAt: blog.updatedAt
  };
}

function revalidateBlogPaths(slug = "") {
  const targets = ["/blog", "/id/blog", "/en/blog", "/sitemap.xml"];
  const normalizedSlug = String(slug || "").trim();
  if (normalizedSlug) {
    targets.push(`/blog/${normalizedSlug}`, `/id/blog/${normalizedSlug}`, `/en/blog/${normalizedSlug}`);
  }

  for (const target of targets) {
    try {
      revalidatePath(target);
    } catch {
      // Ignore revalidation errors to keep API response successful.
    }
  }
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
  const blogs = sortBlogsNewestFirst(normalizeBlogCollection(db.blogs)).map((blog) => toAdminBlogItem(blog));

  return NextResponse.json({ blogs });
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
    return NextResponse.json({ message: "Form blog tidak valid." }, { status: 400 });
  }

  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const content = String(formData.get("content") || "").trim();
  const keywords = String(formData.get("keywords") || "").trim();
  const imageUrlInput = String(formData.get("imageUrl") || "").trim();
  const imageFile = formData.get("image");
  const now = new Date().toISOString();

  if (title.length < 3) {
    return NextResponse.json({ message: "Judul blog minimal 3 karakter." }, { status: 400 });
  }

  if (content.length < 10) {
    return NextResponse.json({ message: "Konten blog minimal 10 karakter." }, { status: 400 });
  }

  let uploadedImageUrl = "";
  try {
    uploadedImageUrl = await saveBlogImage(imageFile);
  } catch (error) {
    return NextResponse.json({ message: error?.message || "Gagal upload gambar blog." }, { status: 400 });
  }

  const inputRecord = normalizeBlogRecord(
    {
      title,
      description,
      content,
      keywords: parseBlogKeywords(keywords),
      imageUrl: uploadedImageUrl || normalizeBlogImageUrl(imageUrlInput),
      createdBy: currentUser.id,
      createdAt: now,
      updatedAt: now
    },
    { now }
  );

  const result = await updateDb((db) => {
    const existingBlogs = normalizeBlogCollection(db.blogs);
    const nextSlug = createUniqueBlogSlug(inputRecord.slug || inputRecord.title, existingBlogs.map((item) => item.slug));
    const nextBlog = {
      ...inputRecord,
      slug: nextSlug,
      createdAt: now,
      updatedAt: now
    };

    db.blogs = [nextBlog, ...existingBlogs];

    return {
      blog: toAdminBlogItem(nextBlog)
    };
  });

  revalidateBlogPaths(result?.blog?.slug);

  return NextResponse.json({
    message: "Blog berhasil ditambahkan.",
    blog: result.blog
  });
}

export async function PATCH(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return forbiddenResponse();
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: "Payload tidak valid." }, { status: 400 });
  }

  const blogId = String(payload?.blogId || "").trim();
  const keywordText = String(payload?.keywords || "").trim();
  if (!blogId) {
    return NextResponse.json({ message: "blogId wajib diisi." }, { status: 400 });
  }

  const parsedKeywords = parseBlogKeywords(keywordText);
  if (parsedKeywords.length === 0) {
    return NextResponse.json({ message: "Keyword minimal satu." }, { status: 400 });
  }

  const now = new Date().toISOString();
  const result = await updateDb((db) => {
    const blogs = normalizeBlogCollection(db.blogs);
    const target = blogs.find((item) => item.id === blogId);

    if (!target) {
      return { error: "Blog tidak ditemukan.", status: 404 };
    }

    target.keywords = ensureBlogBrandKeyword(parsedKeywords);
    target.updatedAt = now;
    db.blogs = blogs;

    return {
      blog: toAdminBlogItem(target)
    };
  });

  if (result?.error) {
    return NextResponse.json({ message: result.error }, { status: result.status || 400 });
  }

  revalidateBlogPaths(result?.blog?.slug);

  return NextResponse.json({
    message: "Keyword blog berhasil diperbarui.",
    blog: result.blog
  });
}
