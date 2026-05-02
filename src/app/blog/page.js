import Link from "next/link";
import { buildBlogExcerpt, ensureBlogBrandKeyword, normalizeBlogCollection, sortBlogsNewestFirst, withBlogBrandPrefix } from "@/lib/blogs";
import { generateCanonicalUrl } from "@/lib/canonical-url";
import { readDbReadonly } from "@/lib/db";

export const revalidate = 60;

export const metadata = {
  title: withBlogBrandPrefix("Blog"),
  description: "Artikel terbaru, tips, dan update layanan.",
  keywords: ensureBlogBrandKeyword(["blog", "artikel", "nokos", "nomor virtual", "otp"]),
  alternates: {
    canonical: generateCanonicalUrl("/blog")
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
    type: "website",
    title: withBlogBrandPrefix("Blog - Artikel Terbaru"),
    description: "Artikel terbaru, tips, dan update layanan.",
    url: generateCanonicalUrl("/blog")
  },
  twitter: {
    card: "summary_large_image",
    title: withBlogBrandPrefix("Blog - Artikel Terbaru"),
    description: "Artikel terbaru, tips, dan update layanan."
  }
};

function formatDate(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "-";
  }

  return parsed.toLocaleDateString("id-ID", {
    dateStyle: "medium"
  });
}

async function loadBlogs() {
  const db = await readDbReadonly();
  return sortBlogsNewestFirst(normalizeBlogCollection(db.blogs));
}

export default async function BlogPage() {
  const blogs = await loadBlogs();

  return (
    <div className="kv-blog-page">
      <header className="kv-blog-header">
        <div className="container">
          <div className="kv-blog-header-row">
            <div>
              <p className="kv-blog-kicker">Blog</p>
              <h1>Artikel Terbaru</h1>
              <p className="kv-blog-subtitle">
                Lihat update, panduan, dan insight terbaru. Deskripsi panjang dipotong dulu, klik artikelnya untuk
                baca versi lengkap.
              </p>
            </div>
            <Link href="/" className="btn btn-light" scroll={false}>
              <i className="bi bi-arrow-left me-2" />
              Kembali
            </Link>
          </div>
        </div>
      </header>

      <main className="container py-4 py-lg-5">
        {blogs.length === 0 ? (
          <div className="alert alert-light border text-center py-5">
            <h2 className="h5 mb-2">Belum ada artikel.</h2>
            <p className="text-muted mb-0">Admin bisa menambahkan artikel baru dari panel admin.</p>
          </div>
        ) : (
          <div className="row g-4">
            {blogs.map((blog) => (
              <article key={blog.id} className="col-12 col-md-6 col-xl-4">
                <div className="card h-100 shadow-sm kv-blog-card">
                  {blog.imageUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={blog.imageUrl}
                        alt={blog.title}
                        className="card-img-top kv-blog-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    </>
                  ) : (
                    <div className="kv-blog-cover kv-blog-cover-placeholder">
                      <i className="bi bi-image" />
                    </div>
                  )}

                  <div className="card-body d-flex flex-column">
                    <p className="kv-blog-date mb-2">{formatDate(blog.createdAt)}</p>
                    <h2 className="h5 mb-2">{blog.title}</h2>
                    <p className="text-muted mb-3 flex-grow-1">{buildBlogExcerpt(blog, 140)}</p>
                    <Link href={`/blog/${blog.slug}`} className="btn btn-outline-success btn-sm align-self-start" scroll={false}>
                      Baca Selengkapnya
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
