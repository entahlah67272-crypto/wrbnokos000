import { resolveSiteUrl } from "@/lib/site-url";
import { normalizeBlogCollection, sortBlogsNewestFirst } from "@/lib/blogs";
import { readDbReadonly } from "@/lib/db";

export const revalidate = 3600;

export default async function sitemap() {
  const baseUrl = resolveSiteUrl();
  const now = new Date();
  const db = await readDbReadonly();
  const blogs = sortBlogsNewestFirst(normalizeBlogCollection(db.blogs));
  
  const routes = [
    "",
    "/login",
    "/register",
    "/terms",
    "/privacy",
    "/reviews",
    "/tutorials",
    "/blog",
    "/status"
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: route === "" ? 1 : 0.8,
  }));

  const blogRoutes = blogs.map((blog) => {
    const parsed = new Date(blog.updatedAt || blog.createdAt || now);
    const lastModified = Number.isNaN(parsed.getTime()) ? now : parsed;

    return {
      url: `${baseUrl}/blog/${blog.slug}`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.7
    };
  });

  return [...routes, ...blogRoutes];
}
