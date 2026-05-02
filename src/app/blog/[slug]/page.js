import Link from "next/link";
import { notFound } from "next/navigation";
import { buildBlogExcerpt, ensureBlogBrandKeyword, normalizeBlogCollection, withBlogBrandPrefix } from "@/lib/blogs";
import { generateCanonicalUrl } from "@/lib/canonical-url";
import { readDbReadonly } from "@/lib/db";

export const revalidate = 60;

function formatDate(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "-";
  }

  return parsed.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

async function findBlogBySlug(slug) {
  const normalizedSlug = String(slug || "").trim().toLowerCase();
  if (!normalizedSlug) {
    return null;
  }

  const db = await readDbReadonly();
  const blogs = normalizeBlogCollection(db.blogs);
  return blogs.find((item) => item.slug === normalizedSlug) || null;
}

export async function generateMetadata({ params }) {
  const resolvedParams = await params;
  const blog = await findBlogBySlug(resolvedParams?.slug);

  if (!blog) {
    return {
      title: withBlogBrandPrefix("Blog Tidak Ditemukan")
    };
  }

  const description = blog.description || buildBlogExcerpt(blog, 160);
  const keywords = ensureBlogBrandKeyword([...(Array.isArray(blog.keywords) ? blog.keywords : []), "blog", "artikel", "nokos", "otp", blog.title]);
  const brandedTitle = withBlogBrandPrefix(blog.title);
  return {
    title: brandedTitle,
    description,
    keywords,
    alternates: {
      canonical: generateCanonicalUrl(`/blog/${blog.slug}`)
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1
      }
    },
    openGraph: {
      type: "article",
      title: brandedTitle,
      description,
      url: generateCanonicalUrl(`/blog/${blog.slug}`),
      images: blog.imageUrl
        ? [
            {
              url: blog.imageUrl,
              alt: blog.title
            }
          ]
        : undefined,
      publishedTime: blog.createdAt,
      modifiedTime: blog.updatedAt || blog.createdAt
    },
    twitter: {
      card: blog.imageUrl ? "summary_large_image" : "summary",
      title: brandedTitle,
      description,
      images: blog.imageUrl ? [blog.imageUrl] : undefined
    }
  };
}

export default async function BlogDetailPage({ params }) {
  const resolvedParams = await params;
  const blog = await findBlogBySlug(resolvedParams?.slug);

  if (!blog) {
    notFound();
  }

  const paragraphs = String(blog.content || blog.description || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="kv-blog-page">
      <main className="container py-4 py-lg-5">
        <div className="mb-3">
          <Link href="/blog" className="btn btn-light border" scroll={false}>
            <i className="bi bi-arrow-left me-2" />
            Kembali ke Blog
          </Link>
        </div>

        <article className="card border-0 shadow-sm kv-blog-detail">
          {blog.imageUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={blog.imageUrl} alt={blog.title} className="kv-blog-detail-cover" loading="lazy" decoding="async" />
            </>
          ) : null}

          <div className="card-body p-4 p-lg-5">
            <p className="kv-blog-date mb-2">Dipublikasikan {formatDate(blog.createdAt)}</p>
            <h1 className="mb-3">{blog.title}</h1>

            {blog.description ? <p className="lead mb-4">{blog.description}</p> : null}

            <div className="kv-blog-content">
              {paragraphs.length > 0 ? (
                paragraphs.map((paragraph, index) => <p key={`${blog.id}-paragraph-${index}`}>{paragraph}</p>)
              ) : (
                <p>{blog.description || "-"}</p>
              )}
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
