"use client";

import Link from "next/link";
import { useMemo } from "react";
import useSWR from "swr";
import AppBottomNav from "@/components/AppBottomNav";
import StatusPage from "@/components/StatusPage";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import useSiteSettings from "@/hooks/useSiteSettings";
import useMaintenanceStatus from "@/hooks/useMaintenanceStatus";
import { useJsonLdSchemas } from "@/hooks/useJsonLdSchema";
import { getLocale, getUiCopy } from "@/lib/ui-copy";
import { censorProfanity } from "@/lib/sanitization";
import { generateBreadcrumbSchema, generateFAQSchema, generateAggregateRatingSchema } from "@/lib/schema-generator";

function formatReviewDate(value, locale = "id-ID") {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return date.toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

export default function ReviewsPage() {
  const siteSettings = useSiteSettings();
  const maintenanceStatus = useMaintenanceStatus();
  const copy = getUiCopy(siteSettings.language);
  const locale = getLocale(siteSettings.language);
  const { user } = useCurrentUser();
  const { data, isLoading: loadingReviews } = useSWR("/api/reviews?limit=60", {
    dedupingInterval: 60_000,
    revalidateOnFocus: false,
    keepPreviousData: true
  });
  const reviews = Array.isArray(data?.reviews) ? data.reviews : [];

  // JSON-LD Schema injection for SEO
  const reviewsBreadcrumbSchema = useMemo(
    () => ({
      "breadcrumb": generateBreadcrumbSchema([
        { name: "Home", url: "/" },
        { name: "Reviews", url: "/reviews" }
      ])
    }),
    []
  );

  // Generate aggregate rating schema from all reviews
  const aggregateRatingSchema = useMemo(() => {
    if (reviews.length === 0) return {};
    
    const totalRating = reviews.reduce((sum, review) => sum + (review.rating || 0), 0);
    const avgRating = (totalRating / reviews.length).toFixed(1);
    
    return {
      "aggregate-rating": generateAggregateRatingSchema({
        name: "Virtual Number OTP Service Reviews",
        ratingValue: parseFloat(avgRating),
        reviewCount: reviews.length
      })
    };
  }, [reviews]);

  // Generate FAQ schema for common questions about the service
  const faqSchema = useMemo(
    () => ({
      "faq-schema": generateFAQSchema([
        {
          question: "Apa itu Virtual Number OTP Service?",
          answer: "Layanan Virtual Number OTP menyediakan nomor telepon virtual untuk menerima OTP dari berbagai aplikasi dan layanan online."
        },
        {
          question: "Bagaimana cara menggunakan layanan ini?",
          answer: "1. Pilih negara dan operator yang diinginkan. 2. Pilih aplikasi/layanan yang ingin Anda gunakan. 3. Lanjutkan dengan melakukan pembayaran. 4. OTP akan diterima dalam hitungan detik."
        },
        {
          question: "Berapa lama nomor virtual berlaku?",
          answer: "Nomor virtual berlaku untuk satu transaksi OTP saja. Setelah OTP diterima, nomor akan di-recycle untuk pengguna lain."
        },
        {
          question: "Apa do if OTP tidak diterima dalam waktu lama?",
          answer: "Jika OTP tidak diterima dalam 5 menit, sistem akan membatalkan pesanan secara otomatis. Saldo akan dikembalikan penuh ke akun Anda."
        }
      ])
    }),
    []
  );

  // Combine all schemas
  const allSchemas = useMemo(
    () => ({ ...reviewsBreadcrumbSchema, ...aggregateRatingSchema, ...faqSchema }),
    [reviewsBreadcrumbSchema, aggregateRatingSchema, faqSchema]
  );

  useJsonLdSchemas(allSchemas);

  if (maintenanceStatus.enabled) {
    return (
      <StatusPage
        code="503"
        title="Website Sedang Maintenance"
        description={maintenanceStatus.message}
        primaryHref="/"
        primaryLabel="Coba Lagi"
        secondaryHref="/login"
        secondaryLabel="Masuk Admin"
      />
    );
  }

  return (
    <div className="kv-user-app kv-has-bottom-nav">
      <header className="kv-dep-header px-3 py-4 shadow-sm border-bottom mb-4">
        <div className="row align-items-center">
          <div className="col-auto">
            <Link href="/" className="btn btn-light rounded-circle shadow-sm" aria-label={copy.nav_home || "Beranda"} scroll={false}>
              <i className="bi bi-arrow-left" />
            </Link>
          </div>
          <div className="col">
            <h1 className="h4 mb-1 fw-bold">{copy.home_reviewsTitle || "Ulasan Pengguna"}</h1>
            <p className="text-muted small mb-0">{copy.home_reviewsSubtitle || "Nama user disamarkan, ditampilkan bersama negara pesanan."}</p>
          </div>
        </div>
      </header>

      <main>
        <section className="kv-section kv-section-last">
          <div className="kv-card kv-card-padded">
            {loadingReviews ? (
              <div className="kv-review-list">
                {Array.from({ length: 12 }, (_, i) => (
                  <div key={`review-skeleton-${i}`} className="kv-review-item kv-skeleton-item">
                    <div className="kv-review-head">
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "40%", height: "14px" }} />
                      <div className="kv-skeleton kv-skeleton-text" style={{ width: "30%", height: "10px" }} />
                    </div>
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "60%", height: "12px", marginTop: "8px" }} />
                    <div className="kv-skeleton kv-skeleton-text" style={{ width: "100%", height: "12px", marginTop: "4px" }} />
                  </div>
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <div className="kv-empty-state">{copy.home_reviewsEmpty || "Belum ada ulasan masuk."}</div>
            ) : (
              <div className="kv-review-list">
                {reviews.map((review) => (
                  <article key={review.id} className="kv-review-item">
                    <div className="kv-review-head">
                    <strong>{review.reviewer}</strong>
                    <small>{formatReviewDate(review.createdAt, locale)}</small>
                  </div>
                  <div className="kv-review-meta">
                    <span>{review.country || "-"}</span>
                    <div className="kv-review-stars" aria-label={`Rating ${review.rating}`}>
                      {Array.from({ length: 5 }, (_, index) => (
                        <i
                          key={`${review.id}-star-${index}`}
                          className={`bi ${index < Number(review.rating || 0) ? "bi-star-fill" : "bi-star"}`}
                        />
                      ))}
                    </div>
                  </div>
                  <p>{censorProfanity(review.comment || "") || "-"}</p>
                </article>
              ))}
            </div>
          )}
        </div>
        </section>
      </main>

      <AppBottomNav active="/reviews" user={user} />
    </div>
  );
}
